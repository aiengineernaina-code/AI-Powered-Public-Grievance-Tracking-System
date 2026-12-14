from collections import defaultdict
from datetime import datetime
import logging
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from supabase import Client

from app.core.supabase import get_supabase_admin, require_admin, require_strict_admin
from app.schemas.grievance import DepartmentResponse, GrievancePriority, GrievanceStatus

router = APIRouter(prefix="/admin", tags=["Admin"])
logger = logging.getLogger(__name__)

PRIORITY_RANK = {"critical": 4, "urgent": 4, "high": 3, "medium": 2, "low": 1}


class DepartmentCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=20)
    name: str = Field(..., min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class DepartmentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class AdminRegisterRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr
    password: str | None = Field(default=None, min_length=8, max_length=128)
    role: Literal["admin", "department_staff"] = "admin"
    department_id: str | None = None


def _validate_uuid(value: str, label: str = "ID") -> str:
    try:
        return str(UUID(value))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {label} format.",
        ) from exc


def _parse_date(date_str: str | None, end_of_day: bool = False) -> str | None:
    if not date_str or not date_str.strip():
        return None
    try:
        dt = datetime.strptime(date_str.strip(), "%Y-%m-%d")
        if end_of_day:
            return dt.strftime("%Y-%m-%dT23:59:59+00:00")
        return dt.strftime("%Y-%m-%dT00:00:00+00:00")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Expected YYYY-MM-DD.",
        ) from exc


@router.get("/stats")
def get_admin_stats(
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, int]:
    """Return real-time grievance, department, and citizen counts for the Admin Dashboard."""
    grievances = supabase.table("grievances").select("id, status, priority").execute().data or []
    departments = supabase.table("departments").select("id").execute().data or []
    citizens = supabase.table("profiles").select("id").eq("role", "citizen").execute().data or []

    pending = sum(1 for g in grievances if g.get("status") in ("submitted", "under_review"))
    in_progress = sum(1 for g in grievances if g.get("status") == "in_progress")
    resolved = sum(1 for g in grievances if g.get("status") == "resolved")
    rejected = sum(1 for g in grievances if g.get("status") == "rejected")
    high_priority = sum(1 for g in grievances if g.get("priority") in ("high", "critical", "urgent"))

    return {
        "total": len(grievances),
        "pending": pending,
        "in_progress": in_progress,
        "resolved": resolved,
        "rejected": rejected,
        "high_priority": high_priority,
        "department_count": len(departments),
        "citizen_count": len(citizens),
    }


@router.get("/grievances")
def list_admin_grievances(
    search: str | None = Query(default=None, max_length=120),
    department_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    priority: GrievancePriority | None = Query(default=None),
    status_filter: GrievanceStatus | None = Query(default=None, alias="status"),
    sort: Literal["newest", "oldest", "priority"] = Query(default="newest"),
    limit: int | None = Query(default=None, ge=1, le=500),
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> list[dict[str, Any]]:
    """List all grievances with citizen & department details, search, filters, and sorting."""
    query = supabase.table("grievances").select(
        "id, tracking_code, citizen_id, department_id, title, description, category, "
        "ai_category, ai_priority, ai_confidence, ai_summary, ai_suggested_department, "
        "priority, status, location, attachment_url, created_at, updated_at"
    )
    if department_id:
        query = query.eq("department_id", _validate_uuid(department_id, "department ID"))
    if category:
        query = query.eq("category", category)
    if priority:
        query = query.eq("priority", priority)
    if status_filter:
        query = query.eq("status", status_filter)

    query = query.order("created_at", desc=(sort != "oldest"))
    if limit is not None:
        query = query.limit(limit)
    rows = query.execute().data or []

    depts = supabase.table("departments").select("id, name").execute().data or []
    dept_map = {d["id"]: d["name"] for d in depts}

    citizen_ids = list({row.get("citizen_id") for row in rows if row.get("citizen_id")})
    profiles = (
        supabase.table("profiles")
        .select("id, full_name, email")
        .in_("id", citizen_ids)
        .execute()
        .data
        or []
    ) if citizen_ids else []
    profile_map = {p["id"]: p for p in profiles}

    enriched: list[dict[str, Any]] = []
    for row in rows:
        citizen = profile_map.get(row.get("citizen_id"), {})
        item = {
            **row,
            "department_name": dept_map.get(row.get("department_id")) if row.get("department_id") else None,
            "citizen_name": citizen.get("full_name") or "Citizen",
            "citizen_email": citizen.get("email") or "",
            "citizen_phone": citizen.get("phone") or "",
        }
        enriched.append(item)

    if search and search.strip():
        needle = search.strip().lower()
        enriched = [
            item
            for item in enriched
            if needle in (item.get("tracking_code") or "").lower()
            or needle in (item.get("title") or "").lower()
            or needle in (item.get("location") or "").lower()
            or needle in (item.get("citizen_name") or "").lower()
            or needle in (item.get("citizen_email") or "").lower()
        ]

    if sort == "priority":
        enriched.sort(
            key=lambda r: (PRIORITY_RANK.get(r.get("priority", "medium"), 0), r.get("created_at", "")),
            reverse=True,
        )

    return enriched


@router.get("/analytics")
def get_admin_analytics(
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Return aggregated analytics computed from real Supabase grievance records."""
    start_iso = _parse_date(start_date, end_of_day=False)
    end_iso = _parse_date(end_date, end_of_day=True)

    query = supabase.table("grievances").select(
        "id, department_id, category, priority, status, created_at"
    )
    if start_iso:
        query = query.gte("created_at", start_iso)
    if end_iso:
        query = query.lte("created_at", end_iso)

    rows = query.order("created_at", desc=False).execute().data or []
    depts = supabase.table("departments").select("id, name").execute().data or []
    dept_map = {d["id"]: d["name"] for d in depts}

    dept_counts: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "resolved": 0, "pending": 0})
    cat_counts: dict[str, int] = defaultdict(int)
    prio_counts: dict[str, int] = defaultdict(int)
    monthly_counts: dict[str, dict[str, int]] = defaultdict(lambda: {"submitted": 0, "resolved": 0})
    status_summary = {"resolved": 0, "pending": 0, "in_progress": 0, "rejected": 0}

    for row in rows:
        dept_name = dept_map.get(row.get("department_id")) or "Unassigned"
        cat_name = row.get("category") or "Other"
        prio = row.get("priority") or "medium"
        st = row.get("status") or "submitted"
        month_key = (row.get("created_at") or "")[:7] or "Unknown"

        dept_counts[dept_name]["total"] += 1
        cat_counts[cat_name] += 1
        prio_counts[prio] += 1
        monthly_counts[month_key]["submitted"] += 1

        if st == "resolved":
            dept_counts[dept_name]["resolved"] += 1
            monthly_counts[month_key]["resolved"] += 1
            status_summary["resolved"] += 1
        elif st == "in_progress":
            status_summary["in_progress"] += 1
        elif st == "rejected":
            status_summary["rejected"] += 1
        else:
            dept_counts[dept_name]["pending"] += 1
            status_summary["pending"] += 1

    by_department = [
        {"name": name, "count": counts["total"], "resolved": counts["resolved"]}
        for name, counts in sorted(dept_counts.items(), key=lambda x: x[1]["total"], reverse=True)
    ]
    by_category = [
        {"name": name, "count": count}
        for name, count in sorted(cat_counts.items(), key=lambda x: x[1], reverse=True)
    ]
    monthly_trends = [
        {"month": month, "submitted": vals["submitted"], "resolved": vals["resolved"]}
        for month, vals in sorted(monthly_counts.items())
    ]
    priority_distribution = [
        {"priority": p, "count": prio_counts.get(p, 0)}
        for p in ("critical", "high", "medium", "low")
    ]
    department_performance = [
        {
            "department": name,
            "total": counts["total"],
            "resolved": counts["resolved"],
            "pending": counts["pending"],
            "resolution_rate": round((counts["resolved"] / counts["total"]) * 100, 1)
            if counts["total"] > 0
            else 0.0,
        }
        for name, counts in sorted(dept_counts.items(), key=lambda x: x[1]["total"], reverse=True)
    ]

    return {
        "total_records": len(rows),
        "by_department": by_department,
        "by_category": by_category,
        "monthly_trends": monthly_trends,
        "status_summary": status_summary,
        "priority_distribution": priority_distribution,
        "department_performance": department_performance,
    }


@router.get("/citizens")
def list_citizens(
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> list[dict[str, Any]]:
    """List registered citizen profiles with their grievance counts."""
    profiles = (
        supabase.table("profiles")
        .select("id, full_name, email, phone, role, created_at")
        .eq("role", "citizen")
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )
    grievances = supabase.table("grievances").select("citizen_id").execute().data or []
    counts: dict[str, int] = defaultdict(int)
    for g in grievances:
        if g.get("citizen_id"):
            counts[g["citizen_id"]] += 1

    return [{**p, "grievance_count": counts.get(p["id"], 0)} for p in profiles]


@router.post("/departments", response_model=DepartmentResponse, status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Create a new government department (Admin only)."""
    code = payload.code.strip().upper()
    name = payload.name.strip()

    existing = supabase.table("departments").select("id").eq("code", code).limit(1).execute()
    if existing.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Department with code '{code}' already exists.",
        )

    res = (
        supabase.table("departments")
        .insert({"code": code, "name": name, "description": (payload.description or "").strip() or None})
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to create department.")
    return res.data[0]


@router.patch("/departments/{dept_id}", response_model=DepartmentResponse)
def update_department(
    dept_id: str,
    payload: DepartmentUpdate,
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Update a department's name or description (Admin only)."""
    valid_id = _validate_uuid(dept_id, "department ID")
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"]:
        updates["name"] = updates["name"].strip()
    if "description" in updates and updates["description"] is not None:
        updates["description"] = updates["description"].strip() or None

    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields provided to update.")

    res = supabase.table("departments").update(updates).eq("id", valid_id).execute()
    if not res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
    return res.data[0]


@router.delete("/departments/{dept_id}")
def delete_department(
    dept_id: str,
    _admin: dict[str, Any] = Depends(require_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, str]:
    """Delete a department if no grievances are assigned to it (Admin only)."""
    valid_id = _validate_uuid(dept_id, "department ID")
    assigned = supabase.table("grievances").select("id").eq("department_id", valid_id).limit(1).execute()
    if assigned.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete a department that has assigned grievances.",
        )

    res = supabase.table("departments").delete().eq("id", valid_id).execute()
    if not res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
    return {"message": "Department deleted successfully.", "id": valid_id}


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_admin_account(
    payload: AdminRegisterRequest,
    _admin: dict[str, Any] = Depends(require_strict_admin),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Register a new administrator or department staff account (Admin only)."""
    email = payload.email.strip().lower()
    full_name = payload.full_name.strip() if payload.full_name else ""
    dept_id = _validate_uuid(payload.department_id, "department ID") if payload.department_id else None
    if dept_id:
        dept_check = supabase.table("departments").select("id").eq("id", dept_id).limit(1).execute()
        if not dept_check.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected department does not exist.",
            )

    existing = supabase.table("profiles").select("id, full_name, role, department_id").ilike("email", email).limit(1).execute()
    if existing.data:
        # Allow a full administrator to repair accounts created before role
        # persistence was verified. This never changes the account password.
        existing_id = existing.data[0]["id"]
        repaired_profile = (
            supabase.table("profiles")
            .update({"role": payload.role, "department_id": dept_id if payload.role == "department_staff" else None})
            .eq("id", existing_id)
            .execute()
        )
        if not repaired_profile.data or repaired_profile.data[0].get("role") != payload.role:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not update the existing account role. Check the profiles table and backend logs.",
            )
        try:
            supabase.auth.admin.update_user_by_id(
                existing_id,
                {"app_metadata": {"role": payload.role, "department_id": dept_id}},
            )
        except Exception:
            # The profiles row remains authoritative for authorization.
            logger.exception("Could not synchronize app metadata for profile %s", existing_id)
        return {
            "id": existing_id,
            "email": email,
            "full_name": existing.data[0].get("full_name") or full_name,
            "role": payload.role,
            "department_id": dept_id if payload.role == "department_staff" else None,
            "message": "Existing account role updated successfully. Its password was not changed.",
        }

    if len(full_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name is required when creating a new account.",
        )
    if not payload.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password is required when creating a new account.",
        )

    try:
        created = supabase.auth.admin.create_user(
            {
                "email": email,
                "password": payload.password,
                "email_confirm": True,
                "user_metadata": {"full_name": full_name},
                # app_metadata is server-managed; unlike user_metadata, users cannot edit it.
                "app_metadata": {"role": payload.role, "department_id": dept_id},
            }
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unable to create administrator account: {exc}",
        ) from exc

    user = getattr(created, "user", None)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase did not return the created administrator user.",
        )

    profile_row: dict[str, Any] = {
        "id": user.id,
        "full_name": full_name,
        "email": email,
        "role": payload.role,
    }
    if dept_id:
        profile_row["department_id"] = dept_id

    try:
        profile_result = supabase.table("profiles").upsert(profile_row, on_conflict="id").execute()
        saved_profile = profile_result.data[0] if profile_result.data else None
        if not saved_profile or saved_profile.get("role") != payload.role:
            # The auth trigger may have inserted a citizen profile before this upsert.
            # Explicitly update it and verify that the intended role was persisted.
            corrected = (
                supabase.table("profiles")
                .update(profile_row)
                .eq("id", user.id)
                .execute()
            )
            saved_profile = corrected.data[0] if corrected.data else None
        if not saved_profile or saved_profile.get("role") != payload.role:
            raise RuntimeError("The administrator profile role was not persisted.")
    except Exception as exc:
        try:
            supabase.auth.admin.delete_user(user.id)
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save administrator profile; account creation was rolled back.",
        ) from exc

    return {
        "id": user.id,
        "email": email,
        "full_name": full_name,
        "role": payload.role,
        "department_id": dept_id,
        "message": "Administrator account registered successfully.",
    }
