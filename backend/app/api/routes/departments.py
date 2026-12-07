from fastapi import APIRouter, Depends
from supabase import Client

from app.core.supabase import get_supabase_admin
from app.schemas.grievance import DepartmentResponse

router = APIRouter(prefix="/departments", tags=["Departments"])


@router.get("", response_model=list[DepartmentResponse])
def list_departments(supabase: Client = Depends(get_supabase_admin)) -> list[dict]:
    """List all public departments available for grievance routing."""
    result = supabase.table("departments").select("id, code, name, description").order("name").execute()
    return result.data or []
