import logging
from functools import lru_cache
from typing import Any
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client, create_client

from app.core.config import Settings, get_settings

bearer_scheme = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def _cached_supabase_admin_client(url: str, service_role_key: str) -> Client:
    """Reuse the HTTP connection pool across API requests."""
    return create_client(url, service_role_key)


def get_supabase_admin(settings: Settings = Depends(get_settings)) -> Client:
    """Return a Supabase client authenticated with the service role key."""
    if not settings.is_supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase credentials are not configured on the backend.",
        )
    return _cached_supabase_admin_client(settings.supabase_url, settings.supabase_service_role_key)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    supabase: Client = Depends(get_supabase_admin),
) -> dict[str, Any]:
    """Validate a Supabase JWT and return the authenticated user and profile."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is required.",
        )

    token = credentials.credentials
    try:
        user_response = supabase.auth.get_user(token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    user = getattr(user_response, "user", None)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )

    try:
        profile_result = (
            supabase.table("profiles")
            .select("id, full_name, email, role, department_id")
            .eq("id", user.id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        logger.exception("Unable to read the authenticated user's profile role")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify your account role from the profiles table. Check the backend connection and database schema.",
        ) from exc
    if profile_result.data:
        profile = profile_result.data[0]
    else:
        # Ensure a profile row exists so grievance foreign keys never fail
        metadata = getattr(user, "user_metadata", None) or {}
        app_metadata = getattr(user, "app_metadata", None) or {}
        trusted_role = app_metadata.get("role")
        if trusted_role not in ("admin", "department_staff"):
            trusted_role = "citizen"
        new_profile = {
            "id": user.id,
            "full_name": metadata.get("full_name", "") or "",
            "email": user.email,
            "phone": metadata.get("phone") or None,
            "role": trusted_role,
            "department_id": app_metadata.get("department_id") if trusted_role == "department_staff" else None,
        }
        inserted = supabase.table("profiles").upsert(new_profile).execute()
        profile = inserted.data[0] if inserted.data else {"id": user.id, "role": "citizen"}

    return {
        "id": user.id,
        "email": user.email,
        "role": profile.get("role", "citizen"),
        "profile": profile,
    }


def require_admin(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Ensure the authenticated user has admin or department_staff privileges."""
    if current_user.get("role") not in ("admin", "department_staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required to access this resource.",
        )
    return current_user


def require_strict_admin(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Ensure the authenticated user has full 'admin' privileges."""
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Full administrator privileges are required to perform this action.",
        )
    return current_user
