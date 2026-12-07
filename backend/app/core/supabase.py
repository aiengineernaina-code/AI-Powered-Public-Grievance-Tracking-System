from typing import Any
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client, create_client

from app.core.config import Settings, get_settings

bearer_scheme = HTTPBearer(auto_error=False)


def get_supabase_admin(settings: Settings = Depends(get_settings)) -> Client:
    """Return a Supabase client authenticated with the service role key."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase credentials are not configured on the backend.",
        )
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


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

    profile_result = (
        supabase.table("profiles")
        .select("id, full_name, email, role, department_id")
        .eq("id", user.id)
        .limit(1)
        .execute()
    )
    profile = profile_result.data[0] if profile_result.data else {"id": user.id, "role": "citizen"}
    return {
        "id": user.id,
        "email": user.email,
        "role": profile.get("role", "citizen"),
        "profile": profile,
    }
