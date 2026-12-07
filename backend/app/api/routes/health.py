from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)) -> dict[str, object]:
    """Return service status and basic environment configuration status."""
    return {
        "status": "ok",
        "environment": settings.app_env,
        "supabase_configured": bool(settings.supabase_url and settings.supabase_service_role_key),
    }
