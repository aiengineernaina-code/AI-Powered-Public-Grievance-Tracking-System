from typing import Any
from fastapi import APIRouter, Depends
from pydantic import BaseModel, EmailStr
from supabase import Client

from app.core.supabase import get_current_user, get_supabase_admin

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.get("/me")
def get_my_profile(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Return the authenticated user's profile and role."""
    return current_user


class EmailCheckRequest(BaseModel):
    email: EmailStr


class EmailCheckResponse(BaseModel):
    exists: bool


@router.post("/check-email", response_model=EmailCheckResponse)
def check_email_exists(
    payload: EmailCheckRequest,
    supabase: Client = Depends(get_supabase_admin),
) -> EmailCheckResponse:
    """Check whether an email is already registered in Supabase."""
    normalized = payload.email.strip().lower()

    profile_result = (
        supabase.table("profiles")
        .select("id")
        .ilike("email", normalized)
        .limit(1)
        .execute()
    )
    if profile_result.data:
        return EmailCheckResponse(exists=True)

    # Fallback check against auth.users in case a user record has no profile row yet
    try:
        page = 1
        while True:
            users = supabase.auth.admin.list_users(page=page, per_page=200)
            if not users:
                break
            if any((getattr(u, "email", None) or "").strip().lower() == normalized for u in users):
                return EmailCheckResponse(exists=True)
            if len(users) < 200:
                break
            page += 1
    except Exception:
        pass

    return EmailCheckResponse(exists=False)
