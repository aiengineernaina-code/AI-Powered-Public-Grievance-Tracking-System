from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.core.supabase import get_current_user, get_supabase_admin
from app.schemas.grievance import (
    GrievanceClassifyRequest,
    GrievanceClassifyResponse,
    GrievanceCreate,
    GrievanceResponse,
    GrievanceStatusUpdate,
)
from app.services.ai_classifier import classify_grievance

router = APIRouter(prefix="/grievances", tags=["Grievances"])


@router.post("/classify", response_model=GrievanceClassifyResponse)
def preview_classification(payload: GrievanceClassifyRequest) -> GrievanceClassifyResponse:
    """Preview AI classification and priority prediction for a complaint."""
    return classify_grievance(payload.title, payload.description)


@router.get("", response_model=list[GrievanceResponse])
def list_grievances(
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> list[dict]:
    """List grievances scoped by user role (citizen sees own, staff/admin sees all)."""
    query = supabase.table("grievances").select("*").order("created_at", desc=True)
    if current_user["role"] == "citizen":
        query = query.eq("citizen_id", current_user["id"])

    result = query.execute()
    return result.data or []


@router.get("/track/{tracking_code}", response_model=dict[str, Any])
def track_grievance(
    tracking_code: str,
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Publicly look up a grievance status and timeline by its tracking code."""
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


@router.post("", response_model=GrievanceResponse, status_code=status.HTTP_201_CREATED)
def create_grievance(
    payload: GrievanceCreate,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict:
    """Submit a new grievance, auto-classify it, and log the initial status update."""
    ai_result = classify_grievance(payload.title, payload.description)

    dept_result = (
        supabase.table("departments")
        .select("id")
        .eq("code", ai_result.department_code)
        .limit(1)
        .execute()
    )
    department_id = dept_result.data[0]["id"] if dept_result.data else None

    record = {
        "citizen_id": current_user["id"],
        "department_id": department_id,
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "category": payload.category or ai_result.category,
        "ai_category": ai_result.category,
        "ai_confidence": ai_result.confidence,
        "priority": payload.priority or ai_result.priority,
        "status": "submitted",
        "location": payload.location,
        "attachment_url": payload.attachment_url,
    }

    insert_result = supabase.table("grievances").insert(record).execute()
    if not insert_result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create grievance.",
        )

    created = insert_result.data[0]
    supabase.table("grievance_updates").insert(
        {
            "grievance_id": created["id"],
            "updated_by": current_user["id"],
            "status": "submitted",
            "comment": f"Grievance registered and classified under {ai_result.category}.",
        }
    ).execute()

    return created


@router.patch("/{grievance_id}/status", response_model=GrievanceResponse)
def update_grievance_status(
    grievance_id: str,
    payload: GrievanceStatusUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
    supabase: Client = Depends(get_supabase_admin),
) -> dict:
    """Update a grievance status and record an audit entry (admin/department_staff only)."""
    if current_user["role"] not in ("admin", "department_staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or department staff can update grievance status.",
        )

    updates: dict[str, Any] = {"status": payload.status}
    if payload.department_id is not None:
        updates["department_id"] = payload.department_id
    if payload.priority is not None:
        updates["priority"] = payload.priority

    result = supabase.table("grievances").update(updates).eq("id", grievance_id).execute()
    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grievance not found.",
        )

    supabase.table("grievance_updates").insert(
        {
            "grievance_id": grievance_id,
            "updated_by": current_user["id"],
            "status": payload.status,
            "comment": payload.comment.strip() or f"Status updated to {payload.status}.",
        }
    ).execute()

    return result.data[0]
