from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

GrievancePriority = Literal["low", "medium", "high", "urgent"]
GrievanceStatus = Literal["submitted", "under_review", "in_progress", "resolved", "rejected"]


class GrievanceClassifyRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=10, max_length=5000)


class GrievanceClassifyResponse(BaseModel):
    category: str
    department_code: str
    priority: GrievancePriority
    confidence: float = Field(..., ge=0.0, le=1.0)


class GrievanceCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=10, max_length=5000)
    category: str | None = Field(default=None, max_length=100)
    priority: GrievancePriority | None = None
    location: str | None = Field(default=None, max_length=255)
    attachment_url: str | None = Field(default=None, max_length=500)


class GrievanceStatusUpdate(BaseModel):
    status: GrievanceStatus
    comment: str = Field(default="", max_length=1000)
    department_id: str | None = None
    priority: GrievancePriority | None = None


class GrievanceUpdateItem(BaseModel):
    id: str
    grievance_id: str
    updated_by: str | None = None
    status: GrievanceStatus
    comment: str
    created_at: datetime


class GrievanceResponse(BaseModel):
    id: str
    tracking_code: str
    citizen_id: str
    department_id: str | None = None
    title: str
    description: str
    category: str
    ai_category: str | None = None
    ai_confidence: float | None = None
    priority: GrievancePriority
    status: GrievanceStatus
    location: str | None = None
    attachment_url: str | None = None
    assigned_to: str | None = None
    created_at: datetime
    updated_at: datetime


class DepartmentResponse(BaseModel):
    id: str
    code: str
    name: str
    description: str | None = None
