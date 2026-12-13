from fastapi import APIRouter, Depends
from supabase import create_client

from app.core.config import Settings, get_settings

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)) -> dict[str, object]:
    """Return service status and basic environment configuration status."""
    return {
        "status": "ok",
        "environment": settings.app_env,
        "supabase_configured": settings.is_supabase_configured,
    }


@router.get("/public/stats")
def public_portal_stats(settings: Settings = Depends(get_settings)) -> dict[str, int]:
    """Return aggregate non-PII grievance and department counts for the public landing page."""
    if not settings.is_supabase_configured:
        return {"total_grievances": 0, "resolved_grievances": 0, "departments_count": 0}

    try:
        supabase = create_client(settings.supabase_url, settings.supabase_service_role_key)
        grievances = supabase.table("grievances").select("status").execute().data or []
        departments = supabase.table("departments").select("id").execute().data or []
        resolved = sum(1 for g in grievances if g.get("status") == "resolved")
        return {
            "total_grievances": len(grievances),
            "resolved_grievances": resolved,
            "departments_count": len(departments),
        }
    except Exception:
        return {"total_grievances": 0, "resolved_grievances": 0, "departments_count": 0}
