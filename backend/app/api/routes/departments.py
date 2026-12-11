from fastapi import APIRouter, Depends
from supabase import Client

from app.core.supabase import get_supabase_admin
from app.schemas.grievance import DepartmentResponse

router = APIRouter(prefix="/departments", tags=["Departments"])

DEFAULT_DEPARTMENTS = [
    {"code": "WATER", "name": "Water Supply", "description": "Drinking water pipelines, leaks, contamination, and supply schedules"},
    {"code": "ELEC", "name": "Electricity", "description": "Power outages, street lights, transformers, and electrical hazards"},
    {"code": "ROADS", "name": "Road & Transportation", "description": "Potholes, traffic signals, road damage, and public transit issues"},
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
    if result.data:
        return result.data

    # Seed default departments automatically if the table is empty
    supabase.table("departments").upsert(DEFAULT_DEPARTMENTS, on_conflict="code").execute()
    seeded = supabase.table("departments").select("id, code, name, description").order("name").execute()
    return seeded.data or []
