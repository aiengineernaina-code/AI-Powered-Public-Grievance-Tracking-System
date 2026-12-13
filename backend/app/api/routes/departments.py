from fastapi import APIRouter, Depends
from supabase import Client

from app.core.supabase import get_supabase_admin
from app.schemas.grievance import DepartmentResponse

router = APIRouter(prefix="/departments", tags=["Departments"])

DEFAULT_DEPARTMENTS = [
    {"code": "WATER", "name": "Water Supply", "description": "Drinking water pipelines, leaks, contamination, and supply schedules"},
    {"code": "ELEC", "name": "Electricity", "description": "Power outages, street lights, transformers, and electrical hazards"},
    {"code": "PWD", "name": "Public Works", "description": "Road damage, potholes, bridges, footpaths, and civic infrastructure"},
    {"code": "TRANS", "name": "Transportation", "description": "Public buses, traffic signals, transit routes, and bus shelters"},
    {"code": "SANIT", "name": "Sanitation", "description": "Garbage collection, drainage blockages, and public cleanliness"},
    {"code": "HEALTH", "name": "Healthcare", "description": "Municipal hospitals, clinics, vector control, and health hazards"},
    {"code": "EDU", "name": "Education", "description": "Public schools, classrooms, scholarships, and educational facilities"},
    {"code": "SAFETY", "name": "Public Safety", "description": "Dangerous structures, open manholes, street safety, and emergency hazards"},
    {"code": "OTHER", "name": "Other", "description": "General civic complaints and inter-departmental requests"},
]


@router.get("", response_model=list[DepartmentResponse])
def list_departments(supabase: Client = Depends(get_supabase_admin)) -> list[dict]:
    """List all public departments available for grievance routing."""
    result = supabase.table("departments").select("id, code, name, description").order("name").execute()
    existing_codes = {row.get("code") for row in (result.data or [])}
    missing = [dept for dept in DEFAULT_DEPARTMENTS if dept["code"] not in existing_codes]

    if missing:
        supabase.table("departments").upsert(missing, on_conflict="code").execute()
        result = supabase.table("departments").select("id, code, name, description").order("name").execute()

    return result.data or []
