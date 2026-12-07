export type GrievancePriority = "low" | "medium" | "high" | "urgent";
export type GrievanceStatus =
  | "submitted"
  | "under_review"
  | "in_progress"
  | "resolved"
  | "rejected";

export interface ClassificationPreview {
  category: string;
  department_code: string;
  priority: GrievancePriority;
  confidence: number;
}

export interface Grievance {
  id: string;
  tracking_code: string;
  citizen_id: string;
  department_id: string | null;
  title: string;
  description: string;
  category: string;
  ai_category: string | null;
  ai_confidence: number | null;
  priority: GrievancePriority;
  status: GrievanceStatus;
  location: string | null;
  attachment_url: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

export interface GrievanceUpdate {
  id: string;
  status: GrievanceStatus;
  comment: string;
  created_at: string;
}

export interface GrievanceTrackResult {
  grievance: Pick<
    Grievance,
    "id" | "tracking_code" | "title" | "category" | "priority" | "status" | "location" | "created_at" | "updated_at"
  >;
  updates: GrievanceUpdate[];
}
