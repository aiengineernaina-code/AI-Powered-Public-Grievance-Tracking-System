export type GrievancePriority = "low" | "medium" | "high" | "critical" | "urgent";
export type GrievanceStatus =
  | "submitted"
  | "under_review"
  | "in_progress"
  | "resolved"
  | "rejected";
export type UserRole = "citizen" | "department_staff" | "admin";

export interface Department {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export interface ClassificationPreview {
  category: string;
  department_code: string;
  suggested_department: string;
  priority: GrievancePriority;
  summary: string;
  confidence: number;
  low_confidence?: boolean;
  confidence_warning?: string | null;
  model_used: string;
  used_fallback: boolean;
  fallback_reason?: string | null;
}

export interface GrievanceUpdateItem {
  id: string;
  grievance_id?: string | null;
  updated_by?: string | null;
  status: GrievanceStatus;
  comment: string;
  created_at: string;
}

export interface Grievance {
  id: string;
  tracking_code: string;
  citizen_id: string;
  department_id: string | null;
  department_name?: string | null;
  title: string;
  description: string;
  category: string;
  ai_category: string | null;
  ai_priority?: GrievancePriority | null;
  ai_confidence: number | null;
  ai_summary?: string | null;
  ai_suggested_department?: string | null;
  ai_model?: string | null;
  ai_used_fallback?: boolean | null;
  ai_overridden_by?: string | null;
  ai_overridden_at?: string | null;
  priority: GrievancePriority;
  status: GrievanceStatus;
  location: string | null;
  attachment_url: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

export interface GrievanceDetail extends Grievance {
  updates: GrievanceUpdateItem[];
}

export interface GrievanceCreatePayload {
  title: string;
  description: string;
  category: string;
  location: string;
  department_id?: string | null;
  priority: GrievancePriority;
  attachment_url?: string | null;
}

export interface GrievanceUpdatePayload {
  title?: string;
  description?: string;
  category?: string;
  location?: string;
  department_id?: string | null;
  priority?: GrievancePriority;
}

export interface GrievanceAICorrectionPayload {
  category?: string;
  priority?: GrievancePriority;
  department_id?: string | null;
  ai_summary?: string;
  comment?: string;
}

export interface GrievanceStatusUpdatePayload {
  status: GrievanceStatus;
  comment?: string;
  department_id?: string | null;
  priority?: GrievancePriority;
}

export interface PublicPortalStats {
  total_grievances: number;
  resolved_grievances: number;
  departments_count: number;
}

export interface AdminStats {
  total: number;
  pending: number;
  in_progress: number;
  resolved: number;
  rejected: number;
  high_priority: number;
  department_count: number;
  citizen_count: number;
}

export interface AdminGrievance extends Grievance {
  citizen_name?: string;
  citizen_email?: string;
  citizen_phone?: string;
}

export interface AdminAnalytics {
  total_records: number;
  by_department: { name: string; count: number; resolved: number }[];
  by_category: { name: string; count: number }[];
  monthly_trends: { month: string; submitted: number; resolved: number }[];
  status_summary: { resolved: number; pending: number; in_progress: number; rejected: number };
  priority_distribution: { priority: string; count: number }[];
  department_performance: {
    department: string;
    total: number;
    resolved: number;
    pending: number;
    resolution_rate: number;
  }[];
}

export interface CitizenRecord {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  created_at: string;
  grievance_count: number;
}

export interface GrievanceTrackResult {
  grievance: Pick<
    Grievance,
    "id" | "tracking_code" | "title" | "category" | "priority" | "status" | "created_at" | "updated_at"
  >;
  updates: GrievanceUpdateItem[];
}
