from datetime import datetime, timezone
import logging
from pathlib import Path
import re
import secrets
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from postgrest.exceptions import APIError
from supabase import Client

from app.core.supabase import get_current_user, get_supabase_admin
from app.schemas.grievance import (
    GrievanceAICorrection,
    GrievanceClassifyRequest,
    GrievanceClassifyResponse,
    GrievanceCreate,
    GrievanceDetailResponse,
    GrievanceResponse,
    GrievanceStatus,
    GrievanceStatusUpdate,
    GrievanceUpdate,
    PublicGrievanceTrackResponse,
)
from app.services.ai_classifier import classify_grievance

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/grievances", tags=["Grievances"])

ATTACHMENT_BUCKET = "grievance-attachments"
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf", ".doc", ".docx"}
MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024  # 5 MB
EDITABLE_STATUSES = {"submitted", "under_review"}
EXTENDED_AI_COLUMNS = (
    "ai_priority",
    "ai_summary",
    "ai_suggested_department",
    "ai_model",
    "ai_used_fallback",
)
TRACKING_CODE_PATTERN = re.compile(
    r"GRV-(?:[0-9A-F]{8}|[0-9]{8}-[0-9A-F]{6}|[0-9]{8}-[0-9A-F]{16})"
)


def _validate_uuid(value: str, label: str = "grievance ID") -> str:
    try:
        return str(UUID(value))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {label} format.",
        ) from exc


def _generate_tracking_code() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    # Tracking codes are used as bearer credentials by the public tracking page.
    # Keep enough entropy to make guessing a grievance impractical.
    random_part = secrets.token_hex(8).upper()
    return f"GRV-{date_part}-{random_part}"


def _department_map(supabase: Client) -> dict[str, str]:
    result = supabase.table("departments").select("id, name").execute()
    return {row["id"]: row["name"] for row in (result.data or [])}


def _enrich_grievance(row: dict[str, Any], dept_names: dict[str, str]) -> dict[str, Any]:
    dept_id = row.get("department_id")
    return {**row, "department_name": dept_names.get(dept_id) if dept_id else None}


def _insert_grievance_with_compat(
    supabase: Client,
    record: dict[str, Any],
) -> dict[str, Any]:
    """Insert grievance, falling back cleanly if optional 002 migration columns are missing."""
    payload = dict(record)
    for attempt in range(4):
        try:
            res = supabase.table("grievances").insert(payload).execute()
            if res.data:
                return res.data[0]
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Database did not return the created grievance.",
            )
        except APIError as exc:
            err_code = getattr(exc, "code", None)
            err_msg = str(getattr(exc, "message", exc)).lower()

            # Missing 002 migration columns (42703 / PGRST204) -> strip extended AI columns and retry
            if (
                err_code in ("42703", "PGRST204")
                or ("column" in err_msg and ("does not exist" in err_msg or "could not find" in err_msg))
            ):
                logger.warning("Extended AI columns missing in DB (%s); inserting core schema columns.", err_msg)
                for col in EXTENDED_AI_COLUMNS:
                    payload.pop(col, None)
                continue

            # Priority check constraint on 001 schema (23514) -> map 'critical' to 'urgent'
            if err_code == "23514" and "priority" in err_msg and payload.get("priority") == "critical":
                logger.warning("DB priority constraint does not allow 'critical' yet; mapping to 'urgent'.")
                payload["priority"] = "urgent"
                continue

            # Unique tracking_code collision (23505) -> regenerate tracking code and retry
            if err_code == "23505" and "tracking_code" in err_msg and attempt < 3:
                payload["tracking_code"] = _generate_tracking_code()
                continue

            logger.exception("Supabase APIError while inserting grievance: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to save grievance due to a database constraint. Please check your inputs.",
            ) from exc
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("Unexpected error while inserting grievance")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="An unexpected server error occurred while submitting your grievance.",
            ) from exc

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Failed to save grievance after retrying.",
    )


def _get_authorized_grievance(
    grievance_id: str,
    current_user: dict[str, Any],
    supabase: Client,
) -> dict[str, Any]:
    valid_id = _validate_uuid(grievance_id)
    result = supabase.table("grievances").select("*").eq("id", valid_id).limit(1).execute()
    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grievance not found.",
        )

    grievance = result.data[0]
    if current_user["role"] == "citizen" and grievance["citizen_id"] != current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this grievance.",
        )
    return grievance


@router.post("/classify", response_model=GrievanceClassifyResponse)
def preview_classification(payload: GrievanceClassifyRequest) -> GrievanceClassifyResponse:
    """Preview AI classification and priority prediction for a complaint."""
    return classify_grievance(payload.title, payload.description)


@router.post("/attachments", status_code=status.HTTP_201_CREATED)
async def upload_attachment(
    file: UploadFile = File(...),
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, str]:
    """Upload a grievance supporting image or document to Supabase Storage."""
    original_name = file.filename or "attachment"
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed: JPG, PNG, WEBP, PDF, DOC, DOCX.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds the 5 MB limit.",
        )

    object_path = f"{current_user['id']}/{secrets.token_hex(8)}{ext}"
    try:
        buckets = supabase.storage.list_buckets()
        if not any(getattr(b, "name", None) == ATTACHMENT_BUCKET or getattr(b, "id", None) == ATTACHMENT_BUCKET for b in buckets):
            supabase.storage.create_bucket(ATTACHMENT_BUCKET, options={"public": True})
    except Exception:
        pass

    try:
        supabase.storage.from_(ATTACHMENT_BUCKET).upload(
            path=object_path,
            file=content,
            file_options={"content-type": file.content_type or "application/octet-stream"},
        )
        public_url = supabase.storage.from_(ATTACHMENT_BUCKET).get_public_url(object_path)
    except Exception as exc:
        logger.exception("Storage upload failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to upload attachment to storage.",
        ) from exc

    return {"attachment_url": public_url, "file_name": original_name}


@router.get("", response_model=list[GrievanceResponse])
def list_grievances(
    status_filter: GrievanceStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=100),
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> list[dict[str, Any]]:
    """List grievances scoped by user role (citizen sees own, staff/admin sees all)."""
    query = supabase.table("grievances").select("*").order("created_at", desc=True)
    if current_user["role"] == "citizen":
        query = query.eq("citizen_id", current_user["id"])
    if status_filter is not None:
        query = query.eq("status", status_filter)

    rows = query.execute().data or []
    if search and search.strip():
        needle = search.strip().lower()
        rows = [
            row
            for row in rows
            if needle in row.get("title", "").lower()
            or needle in row.get("tracking_code", "").lower()
            or needle in row.get("category", "").lower()
            or needle in (row.get("location") or "").lower()
        ]

    dept_names = _department_map(supabase)
    return [_enrich_grievance(row, dept_names) for row in rows]


@router.get("/track/{tracking_code}", response_model=PublicGrievanceTrackResponse)
def track_grievance(
    tracking_code: str,
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Look up non-sensitive grievance status and timeline by tracking code."""
    normalized_code = tracking_code.strip().upper()
    if not TRACKING_CODE_PATTERN.fullmatch(normalized_code):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No grievance found with that tracking code.",
        )

    grievance_result = (
        supabase.table("grievances")
        .select("id, tracking_code, title, category, priority, status, created_at, updated_at")
        .eq("tracking_code", normalized_code)
        .limit(1)
        .execute()
    )
    if not grievance_result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No grievance found with that tracking code.",
        )

    row = grievance_result.data[0]
    public_grievance = {
        "id": row["id"],
        "tracking_code": row["tracking_code"],
        "title": row["title"],
        "category": row["category"],
        "priority": row["priority"],
        "status": row["status"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }
    updates_result = (
        supabase.table("grievance_updates")
        .select("id, status, comment, created_at")
        .eq("grievance_id", row["id"])
        .order("created_at", desc=False)
        .execute()
    )
    public_updates = [
        {
            "id": item["id"],
            "status": item["status"],
            "comment": item["comment"],
            "created_at": item["created_at"],
        }
        for item in (updates_result.data or [])
    ]
    return {
        "grievance": public_grievance,
        "updates": public_updates,
    }


@router.get("/{grievance_id}", response_model=GrievanceDetailResponse)
def get_grievance_by_id(
    grievance_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Retrieve a single grievance and its status history by ID."""
    grievance = _get_authorized_grievance(grievance_id, current_user, supabase)
    dept_names = _department_map(supabase)
    updates_result = (
        supabase.table("grievance_updates")
        .select("id, grievance_id, updated_by, status, comment, created_at")
        .eq("grievance_id", grievance["id"])
        .order("created_at", desc=False)
        .execute()
    )
    enriched = _enrich_grievance(grievance, dept_names)
    enriched["updates"] = updates_result.data or []
    return enriched


@router.post("", response_model=GrievanceResponse, status_code=status.HTTP_201_CREATED)
def create_grievance(
    payload: GrievanceCreate,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Submit a new grievance, generate a unique tracking ID, and log initial status."""
    ai_result = classify_grievance(payload.title, payload.description)

    dept_result = (
        supabase.table("departments")
        .select("id")
        .eq("code", ai_result.department_code)
        .limit(1)
        .execute()
    )
    department_id = dept_result.data[0]["id"] if dept_result.data else None

    tracking_code = _generate_tracking_code()
    record = {
        "tracking_code": tracking_code,
        "citizen_id": current_user["id"],
        "department_id": department_id,
        "title": payload.title,
        "description": payload.description,
        "category": ai_result.category,
        "ai_category": ai_result.category,
        "ai_priority": ai_result.priority,
        "ai_confidence": ai_result.confidence,
        "ai_summary": ai_result.summary,
        "ai_suggested_department": ai_result.suggested_department,
        "ai_model": ai_result.model_used,
        "ai_used_fallback": ai_result.used_fallback,
        "priority": ai_result.priority,
        "status": "submitted",
        "location": payload.location,
        "attachment_url": payload.attachment_url,
    }

    created = _insert_grievance_with_compat(supabase, record)

    try:
        supabase.table("grievance_updates").insert(
            {
                "grievance_id": created["id"],
                "updated_by": current_user["id"],
                "status": "submitted",
                "comment": f"Grievance {created['tracking_code']} submitted under {created['category']}.",
            }
        ).execute()
    except Exception as exc:
        logger.exception("Failed to insert initial grievance_updates entry for %s", created["id"])
        try:
            supabase.table("grievances").delete().eq("id", created["id"]).execute()
        except Exception:
            logger.exception("Failed to roll back grievance %s after status history error", created["id"])
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to record initial status history; grievance submission was rolled back.",
        ) from exc

    dept_names = _department_map(supabase)
    return _enrich_grievance(created, dept_names)


@router.patch("/{grievance_id}", response_model=GrievanceResponse)
@router.put("/{grievance_id}", response_model=GrievanceResponse)
def update_grievance_details(
    grievance_id: str,
    payload: GrievanceUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Update grievance details (citizens can edit only while submitted or under review)."""
    existing = _get_authorized_grievance(grievance_id, current_user, supabase)

    if current_user["role"] == "citizen" and existing["status"] not in EDITABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Grievance can only be edited while its status is 'submitted' or 'under_review'.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if current_user["role"] == "citizen":
        # Classification and assignment are controlled by AI/admins, not citizen edits.
        for field in ("category", "priority", "department_id"):
            updates.pop(field, None)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided to update.",
        )

    if "title" in updates or "description" in updates:
        ai_result = classify_grievance(
            updates.get("title", existing["title"]),
            updates.get("description", existing["description"]),
        )
        dept_result = (
            supabase.table("departments")
            .select("id")
            .eq("code", ai_result.department_code)
            .limit(1)
            .execute()
        )
        updates.update(
            {
                "category": ai_result.category,
                "ai_category": ai_result.category,
                "priority": ai_result.priority,
                "ai_priority": ai_result.priority,
                "ai_confidence": ai_result.confidence,
                "ai_summary": ai_result.summary,
                "ai_suggested_department": ai_result.suggested_department,
                "ai_model": ai_result.model_used,
                "ai_used_fallback": ai_result.used_fallback,
                "department_id": dept_result.data[0]["id"] if dept_result.data else None,
                "ai_overridden_by": None,
                "ai_overridden_at": None,
            }
        )

    if "department_id" in updates and updates["department_id"] is not None:
        valid_dept_id = _validate_uuid(updates["department_id"], "department ID")
        dept_check = supabase.table("departments").select("id").eq("id", valid_dept_id).limit(1).execute()
        if not dept_check.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected department does not exist.",
            )
        updates["department_id"] = valid_dept_id

    try:
        result = supabase.table("grievances").update(updates).eq("id", existing["id"]).execute()
    except APIError as exc:
        logger.exception("Supabase APIError while updating grievance %s: %s", existing["id"], exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to update grievance due to a database constraint.",
        ) from exc

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update grievance.",
        )

    try:
        supabase.table("grievance_updates").insert(
            {
                "grievance_id": existing["id"],
                "updated_by": current_user["id"],
                "status": existing["status"],
                "comment": "Grievance details updated by user.",
            }
        ).execute()
    except Exception as exc:
        logger.exception("Failed to record grievance_updates for %s; rolling back", existing["id"])
        rollback_fields = {k: existing.get(k) for k in updates}
        try:
            supabase.table("grievances").update(rollback_fields).eq("id", existing["id"]).execute()
        except Exception:
            logger.exception("Failed to roll back grievance %s after update history error", existing["id"])
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to record update history; grievance changes were rolled back.",
        ) from exc

    dept_names = _department_map(supabase)
    return _enrich_grievance(result.data[0], dept_names)


@router.patch("/{grievance_id}/classification", response_model=GrievanceResponse)
def correct_ai_classification(
    grievance_id: str,
    payload: GrievanceAICorrection,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Allow authorized administrators or department staff to correct AI predictions."""
    if current_user["role"] not in ("admin", "department_staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or department staff can correct AI predictions.",
        )

    valid_id = _validate_uuid(grievance_id)
    existing_res = supabase.table("grievances").select("*").eq("id", valid_id).limit(1).execute()
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grievance not found.",
        )
    existing = existing_res.data[0]

    updates: dict[str, Any] = {
        "ai_overridden_by": current_user["id"],
        "ai_overridden_at": datetime.now(timezone.utc).isoformat(),
    }
    if payload.category is not None:
        updates["category"] = payload.category.strip()
        updates["ai_category"] = payload.category.strip()
    if payload.priority is not None:
        updates["priority"] = payload.priority
        updates["ai_priority"] = payload.priority
    if payload.ai_summary is not None:
        updates["ai_summary"] = payload.ai_summary.strip()
    if "department_id" in payload.model_fields_set:
        if payload.department_id is None:
            updates["department_id"] = None
            updates["ai_suggested_department"] = "Unassigned"
        else:
            valid_dept_id = _validate_uuid(payload.department_id, "department ID")
            dept_check = supabase.table("departments").select("id, name").eq("id", valid_dept_id).limit(1).execute()
            if not dept_check.data:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Selected department does not exist.",
                )
            updates["department_id"] = valid_dept_id
            updates["ai_suggested_department"] = dept_check.data[0]["name"]

    try:
        result = supabase.table("grievances").update(updates).eq("id", valid_id).execute()
    except APIError as exc:
        if getattr(exc, "code", None) == "42703":
            for col in ("ai_overridden_by", "ai_overridden_at", "ai_summary", "ai_category", "ai_priority", "ai_suggested_department"):
                updates.pop(col, None)
            result = supabase.table("grievances").update(updates).eq("id", valid_id).execute()
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to save AI prediction correction.",
            ) from exc

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save AI prediction correction.",
        )

    note = payload.comment.strip() or "Administrator corrected AI classification/priority."
    try:
        supabase.table("grievance_updates").insert(
            {
                "grievance_id": valid_id,
                "updated_by": current_user["id"],
                "status": existing["status"],
                "comment": note,
            }
        ).execute()
    except Exception as exc:
        logger.exception("Failed to record classification history for %s; rolling back", valid_id)
        rollback_fields = {k: existing.get(k) for k in updates}
        try:
            supabase.table("grievances").update(rollback_fields).eq("id", valid_id).execute()
        except Exception:
            logger.exception("Failed to roll back classification for %s", valid_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to record classification history; changes were rolled back.",
        ) from exc

    dept_names = _department_map(supabase)
    return _enrich_grievance(result.data[0], dept_names)


@router.delete("/{grievance_id}")
def delete_or_withdraw_grievance(
    grievance_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, str]:
    """Delete or withdraw a grievance (subject to status and authorization)."""
    existing = _get_authorized_grievance(grievance_id, current_user, supabase)

    if current_user["role"] == "citizen" and existing["status"] not in EDITABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only grievances in 'submitted' or 'under_review' status can be withdrawn.",
        )

    supabase.table("grievances").delete().eq("id", existing["id"]).execute()
    return {
        "message": f"Grievance {existing['tracking_code']} withdrawn successfully.",
        "id": existing["id"],
    }


@router.patch("/{grievance_id}/status", response_model=GrievanceResponse)
def update_grievance_status(
    grievance_id: str,
    payload: GrievanceStatusUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Update a grievance status and record an audit entry (admin/department_staff only)."""
    if current_user["role"] not in ("admin", "department_staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or department staff can update grievance status.",
        )

    valid_id = _validate_uuid(grievance_id)
    existing_res = supabase.table("grievances").select("*").eq("id", valid_id).limit(1).execute()
    if not existing_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grievance not found.",
        )
    existing = existing_res.data[0]

    updates: dict[str, Any] = {"status": payload.status}
    if payload.department_id is not None:
        valid_dept_id = _validate_uuid(payload.department_id, "department ID")
        dept_check = supabase.table("departments").select("id").eq("id", valid_dept_id).limit(1).execute()
        if not dept_check.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected department does not exist.",
            )
        updates["department_id"] = valid_dept_id
    if payload.priority is not None:
        updates["priority"] = payload.priority

    try:
        result = supabase.table("grievances").update(updates).eq("id", valid_id).execute()
    except APIError as exc:
        err_code = getattr(exc, "code", None)
        err_msg = str(getattr(exc, "message", exc)).lower()
        if err_code == "23514" and "priority" in err_msg and updates.get("priority") == "critical":
            updates["priority"] = "urgent"
            result = supabase.table("grievances").update(updates).eq("id", valid_id).execute()
        else:
            logger.exception("Supabase APIError while updating status for %s: %s", valid_id, exc)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to update grievance status due to a database constraint.",
            ) from exc

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grievance not found.",
        )

    try:
        supabase.table("grievance_updates").insert(
            {
                "grievance_id": valid_id,
                "updated_by": current_user["id"],
                "status": updates["status"],
                "comment": payload.comment.strip() or f"Status updated to {updates['status']}.",
            }
        ).execute()
    except Exception as exc:
        logger.exception("Failed to record status history for %s; rolling back", valid_id)
        rollback_fields = {k: existing.get(k) for k in updates}
        try:
            supabase.table("grievances").update(rollback_fields).eq("id", valid_id).execute()
        except Exception:
            logger.exception("Failed to roll back status update for %s", valid_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to record status history; status update was rolled back.",
        ) from exc

    dept_names = _department_map(supabase)
    return _enrich_grievance(result.data[0], dept_names)
