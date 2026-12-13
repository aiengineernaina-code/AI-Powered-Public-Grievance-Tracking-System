from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, field_validator

GrievancePriority = Literal["low", "medium", "high", "critical", "urgent"]
GrievanceStatus = Literal["submitted", "under_review", "in_progress", "resolved", "rejected"]


def _strip_required(value: str, field_name: str, min_len: int) -> str:
    cleaned = value.strip()
    if len(cleaned) < min_len:
        raise ValueError(f"{field_name} must be at least {min_len} non-whitespace characters.")
    return cleaned


class GrievanceClassifyRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=10, max_length=5000)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _strip_required(value, "Title", 3)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        return _strip_required(value, "Description", 10)


class GrievanceClassifyResponse(BaseModel):
    category: str
    department_code: str
    suggested_department: str
    priority: GrievancePriority
    summary: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    low_confidence: bool = False
    confidence_warning: str | None = None
    model_used: str
    used_fallback: bool = False
    fallback_reason: str | None = None


class GrievanceCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=10, max_length=5000)
    category: str = Field(..., min_length=2, max_length=100)
    priority: GrievancePriority = "medium"
    location: str = Field(..., min_length=3, max_length=255)
    department_id: str | None = Field(default=None, max_length=64)
    attachment_url: str | None = Field(default=None, max_length=1000)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _strip_required(value, "Complaint title", 3)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        return _strip_required(value, "Detailed description", 10)

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        return _strip_required(value, "Complaint category", 2)

    @field_validator("location")
    @classmethod
    def validate_location(cls, value: str) -> str:
        return _strip_required(value, "Location", 3)

    @field_validator("department_id", "attachment_url")
    @classmethod
    def normalize_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GrievanceUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, min_length=10, max_length=5000)
    category: str | None = Field(default=None, min_length=2, max_length=100)
    priority: GrievancePriority | None = None
    location: str | None = Field(default=None, min_length=3, max_length=255)
    department_id: str | None = Field(default=None, max_length=64)
    attachment_url: str | None = Field(default=None, max_length=1000)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        return _strip_required(value, "Complaint title", 3) if value is not None else None

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        return _strip_required(value, "Detailed description", 10) if value is not None else None

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str | None) -> str | None:
        return _strip_required(value, "Complaint category", 2) if value is not None else None

    @field_validator("location")
    @classmethod
    def validate_location(cls, value: str | None) -> str | None:
        return _strip_required(value, "Location", 3) if value is not None else None


class GrievanceAICorrection(BaseModel):
    category: str | None = Field(default=None, min_length=2, max_length=100)
    priority: GrievancePriority | None = None
    department_id: str | None = Field(default=None, max_length=64)
    ai_summary: str | None = Field(default=None, max_length=500)
    comment: str = Field(default="", max_length=500)


class GrievanceStatusUpdate(BaseModel):
    status: GrievanceStatus
    comment: str = Field(default="", max_length=1000)
    department_id: str | None = None
    priority: GrievancePriority | None = None


class GrievanceUpdateItem(BaseModel):
    id: str
    grievance_id: str | None = None
    updated_by: str | None = None
    status: GrievanceStatus
    comment: str
    created_at: datetime


class GrievanceResponse(BaseModel):
    id: str
    tracking_code: str
    citizen_id: str
    department_id: str | None = None
    department_name: str | None = None
    title: str
    description: str
    category: str
    ai_category: str | None = None
    ai_priority: GrievancePriority | None = None
    ai_confidence: float | None = None
    ai_summary: str | None = None
    ai_suggested_department: str | None = None
    ai_model: str | None = None
    ai_used_fallback: bool | None = None
    ai_overridden_by: str | None = None
    ai_overridden_at: datetime | None = None
    priority: GrievancePriority
    status: GrievanceStatus
    location: str | None = None
    attachment_url: str | None = None
    assigned_to: str | None = None
    created_at: datetime
    updated_at: datetime


class GrievanceDetailResponse(GrievanceResponse):
    updates: list[GrievanceUpdateItem] = []


class DepartmentResponse(BaseModel):
    id: str
    code: str
    name: str
    description: str | None = None


class PublicGrievanceTrackInfo(BaseModel):
    id: str
    tracking_code: str
    title: str
    category: str
    priority: GrievancePriority
    status: GrievanceStatus
    created_at: datetime
    updated_at: datetime


class PublicGrievanceTrackUpdate(BaseModel):
    id: str
    status: GrievanceStatus
    comment: str
    created_at: datetime


class PublicGrievanceTrackResponse(BaseModel):
    grievance: PublicGrievanceTrackInfo
    updates: list[PublicGrievanceTrackUpdate] = []
