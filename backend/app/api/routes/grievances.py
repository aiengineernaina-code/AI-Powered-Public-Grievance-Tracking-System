from datetime import datetime, timezone
from pathlib import Path
import secrets
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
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
)
from app.services.ai_classifier import classify_grievance

router = APIRouter(prefix="/grievances", tags=["Grievances"])

ATTACHMENT_BUCKET = "grievance-attachments"
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf", ".doc", ".docx"}
MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024  # 5 MB
EDITABLE_STATUSES = {"submitted", "under_review"}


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
    random_part = secrets.token_hex(3).upper()
    return f"GRV-{date_part}-{random_part}"


def _department_map(supabase: Client) -> dict[str, str]:
    result = supabase.table("departments").select("id, name").execute()
    return {row["id"]: row["name"] for row in (result.data or [])}


def _enrich_grievance(row: dict[str, Any], dept_names: dict[str, str]) -> dict[str, Any]:
    dept_id = row.get("department_id")
    return {**row, "department_name": dept_names.get(dept_id) if dept_id else None}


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
        # Bucket may already exist or creation may be restricted; attempt upload directly
        pass

    try:
        supabase.storage.from_(ATTACHMENT_BUCKET).upload(
            path=object_path,
            file=content,
            file_options={"content-type": file.content_type or "application/octet-stream"},
        )
        public_url = supabase.storage.from_(ATTACHMENT_BUCKET).get_public_url(object_path)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to upload attachment to storage: {exc}",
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


@router.get("/track/{tracking_code}", response_model=dict[str, Any])
def track_grievance(
    tracking_code: str,
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Look up a grievance status and timeline by its tracking code."""
    grievance_result = (
        supabase.table("grievances")
        .select("id, tracking_code, title, category, priority, status, location, created_at, updated_at")
        .eq("tracking_code", tracking_code.strip().upper())
        .limit(1)
        .execute()
    )
    if not grievance_result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No grievance found with that tracking code.",
        )

    grievance = grievance_result.data[0]
    updates_result = (
        supabase.table("grievance_updates")
        .select("id, status, comment, created_at")
        .eq("grievance_id", grievance["id"])
        .order("created_at", desc=False)
        .execute()
    )
    return {
        "grievance": grievance,
        "updates": updates_result.data or [],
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

    department_id = payload.department_id
    if department_id is not None:
        valid_dept_id = _validate_uuid(department_id, "department ID")
        dept_check = supabase.table("departments").select("id").eq("id", valid_dept_id).limit(1).execute()
        if not dept_check.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected department does not exist.",
            )
        department_id = valid_dept_id
    else:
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
        "category": payload.category,
        "ai_category": ai_result.category,
        "ai_priority": ai_result.priority,
        "ai_confidence": ai_result.confidence,
        "ai_summary": ai_result.summary,
        "ai_suggested_department": ai_result.suggested_department,
        "ai_model": ai_result.model_used,
        "ai_used_fallback": ai_result.used_fallback,
        "priority": payload.priority,
        "status": "submitted",
        "location": payload.location,
        "attachment_url": payload.attachment_url,
    }

    insert_result = supabase.table("grievances").insert(record).execute()
    if not insert_result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to submit grievance.",
        )

    created = insert_result.data[0]
    supabase.table("grievance_updates").insert(
        {
            "grievance_id": created["id"],
            "updated_by": current_user["id"],
            "status": "submitted",
            "comment": f"Grievance {created['tracking_code']} submitted under {created['category']}.",
        }
    ).execute()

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
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided to update.",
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

    result = supabase.table("grievances").update(updates).eq("id", existing["id"]).execute()
    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update grievance.",
        )

    supabase.table("grievance_updates").insert(
        {
            "grievance_id": existing["id"],
            "updated_by": current_user["id"],
            "status": existing["status"],
            "comment": "Grievance details updated by user.",
        }
    ).execute()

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
    if payload.priority is not None:
        updates["priority"] = payload.priority
    if payload.ai_summary is not None:
        updates["ai_summary"] = payload.ai_summary.strip()
    if payload.department_id is not None:
        valid_dept_id = _validate_uuid(payload.department_id, "department ID")
        dept_check = supabase.table("departments").select("id").eq("id", valid_dept_id).limit(1).execute()
        if not dept_check.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected department does not exist.",
            )
        updates["department_id"] = valid_dept_id

    result = supabase.table("grievances").update(updates).eq("id", valid_id).execute()
    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save AI prediction correction.",
        )

    note = payload.comment.strip() or "Administrator corrected AI classification/priority."
    supabase.table("grievance_updates").insert(
        {
            "grievance_id": valid_id,
            "updated_by": current_user["id"],
            "status": existing["status"],
            "comment": note,
        }
    ).execute()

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
    updates: dict[str, Any] = {"status": payload.status}
    if payload.department_id is not None:
        updates["department_id"] = _validate_uuid(payload.department_id, "department ID")
    if payload.priority is not None:
        updates["priority"] = payload.priority

    result = supabase.table("grievances").update(updates).eq("id", valid_id).execute()
    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grievance not found.",
        )

    supabase.table("grievance_updates").insert(
        {
            "grievance_id": valid_id,
            "updated_by": current_user["id"],
            "status": payload.status,
            "comment": payload.comment.strip() or f"Status updated to {payload.status}.",
        }
    ).execute()

    dept_names = _department_map(supabase)
    return _enrich_grievance(result.data[0], dept_names)
