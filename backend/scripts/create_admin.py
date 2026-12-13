"""Secure CLI script to provision or promote an initial Admin account in Supabase.

Usage (PowerShell):
    $env:ADMIN_EMAIL="admin@example.com"
    $env:ADMIN_PASSWORD="StrongPassword123!"
    $env:ADMIN_FULL_NAME="System Administrator"
    .\.venv\Scripts\python.exe scripts/create_admin.py
"""

import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from supabase import create_client
from app.core.config import get_settings


def main() -> None:
    settings = get_settings()
    if not settings.is_supabase_configured:
        print("Error: Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env first.")
        sys.exit(1)

    email = (os.getenv("ADMIN_EMAIL") or input("Admin email: ")).strip().lower()
    if not email or "@" not in email:
        print("Error: A valid ADMIN_EMAIL is required.")
        sys.exit(1)

    password = os.getenv("ADMIN_PASSWORD") or getpass.getpass("Admin password (min 8 chars): ")
    if len(password) < 8:
        print("Error: Admin password must be at least 8 characters.")
        sys.exit(1)

    full_name = (os.getenv("ADMIN_FULL_NAME") or "System Administrator").strip()

    supabase = create_client(settings.supabase_url, settings.supabase_service_role_key)

    user_id = None
    page = 1
    while True:
        users = supabase.auth.admin.list_users(page=page, per_page=200)
        if not users:
            break
        for u in users:
            if (getattr(u, "email", None) or "").strip().lower() == email:
                user_id = u.id
                break
        if user_id or len(users) < 200:
            break
        page += 1

    if user_id:
        supabase.auth.admin.update_user_by_id(
            user_id,
            {"password": password, "email_confirm": True, "user_metadata": {"full_name": full_name}},
        )
        print(f"Updated existing Auth user: {email}")
    else:
        created = supabase.auth.admin.create_user(
            {
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {"full_name": full_name},
            }
        )
        user_id = created.user.id
        print(f"Created new Auth user: {email}")

    supabase.table("profiles").upsert(
        {
            "id": user_id,
            "full_name": full_name,
            "email": email,
            "role": "admin",
        }
    ).execute()

    print(f"Admin role granted in public.profiles for {email} (user_id={user_id}).")


if __name__ == "__main__":
    main()
