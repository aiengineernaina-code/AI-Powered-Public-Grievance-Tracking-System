import type {
  AdminAnalytics,
  AdminGrievance,
  AdminStats,
  CitizenRecord,
  ClassificationPreview,
  Department,
  Grievance,
  GrievanceAICorrectionPayload,
  GrievanceCreatePayload,
  GrievanceDetail,
  GrievancePriority,
  GrievanceStatus,
  GrievanceStatusUpdatePayload,
  GrievanceTrackResult,
  GrievanceUpdatePayload,
  PublicPortalStats,
  UserRole,
} from "../types/grievance";
import { supabase } from "./supabase";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = Array.isArray(body.detail)
      ? body.detail.map((item: { msg?: string }) => item.msg ?? "Invalid input").join(", ")
      : body.detail;
    const endpoint = path.split("?")[0];
    throw new Error(detail ?? `Request to ${endpoint} failed with status ${response.status}. Check the backend terminal for the error details.`);
  }

  return response.json() as Promise<T>;
}

export async function checkEmailExists(email: string): Promise<boolean | null> {
  try {
    const result = await request<{ exists: boolean }>("/auth/check-email", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    return result.exists;
  } catch {
    return null;
  }
}

export async function getCurrentUserProfile(
  accessToken: string
): Promise<{ id: string; email: string; role: UserRole }> {
  if (!supabase) {
    throw new Error("Supabase is not configured. Check the frontend environment settings.");
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    throw new Error(authError?.message ?? "Could not verify the signed-in account.");
  }

  // Read the authoritative role from this user's own database profile (RLS applies).
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, role")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Could not read account role from the database: ${profileError.message}`);
  }
  if (!profile || !["citizen", "admin", "department_staff"].includes(profile.role)) {
    throw new Error("No valid account role was found in the database profile.");
  }

  return {
    id: profile.id,
    email: profile.email ?? authData.user.email ?? "",
    role: profile.role as UserRole,
  };
}

export function listDepartments(): Promise<Department[]> {
  return request<Department[]>("/departments");
}

export function classifyGrievance(title: string, description: string): Promise<ClassificationPreview> {
  return request<ClassificationPreview>("/grievances/classify", {
    method: "POST",
    body: JSON.stringify({ title, description }),
  });
}

export function uploadGrievanceAttachment(
  accessToken: string,
  file: File
): Promise<{ attachment_url: string; file_name: string }> {
  const formData = new FormData();
  formData.append("file", file);
  return request<{ attachment_url: string; file_name: string }>("/grievances/attachments", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: formData,
  });
}

export function trackGrievance(trackingCode: string): Promise<GrievanceTrackResult> {
  return request<GrievanceTrackResult>(`/grievances/track/${encodeURIComponent(trackingCode)}`);
}

export function listGrievances(
  accessToken: string,
  filters?: { status?: GrievanceStatus | ""; search?: string }
): Promise<Grievance[]> {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  const qs = params.toString();
  return request<Grievance[]>(`/grievances${qs ? `?${qs}` : ""}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function getGrievanceById(accessToken: string, grievanceId: string): Promise<GrievanceDetail> {
  return request<GrievanceDetail>(`/grievances/${encodeURIComponent(grievanceId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function createGrievance(
  accessToken: string,
  payload: GrievanceCreatePayload
): Promise<Grievance> {
  return request<Grievance>("/grievances", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function updateGrievance(
  accessToken: string,
  grievanceId: string,
  payload: GrievanceUpdatePayload
): Promise<Grievance> {
  return request<Grievance>(`/grievances/${encodeURIComponent(grievanceId)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function correctGrievanceClassification(
  accessToken: string,
  grievanceId: string,
  payload: GrievanceAICorrectionPayload
): Promise<Grievance> {
  return request<Grievance>(`/grievances/${encodeURIComponent(grievanceId)}/classification`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function updateGrievanceStatus(
  accessToken: string,
  grievanceId: string,
  payload: GrievanceStatusUpdatePayload
): Promise<Grievance> {
  return request<Grievance>(`/grievances/${encodeURIComponent(grievanceId)}/status`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function deleteGrievance(
  accessToken: string,
  grievanceId: string
): Promise<{ message: string; id: string }> {
  return request<{ message: string; id: string }>(
    `/grievances/${encodeURIComponent(grievanceId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
}

export function getPublicPortalStats(): Promise<PublicPortalStats> {
  return request<PublicPortalStats>("/public/stats");
}

export function getAdminStats(accessToken: string): Promise<AdminStats> {
  return request<AdminStats>("/admin/stats", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function listAdminGrievances(
  accessToken: string,
  filters?: {
    search?: string;
    department_id?: string;
    category?: string;
    priority?: GrievancePriority | "";
    status?: GrievanceStatus | "";
    sort?: "newest" | "oldest" | "priority";
    limit?: number;
  }
): Promise<AdminGrievance[]> {
  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.department_id) params.set("department_id", filters.department_id);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.priority) params.set("priority", filters.priority);
  if (filters?.status) params.set("status", filters.status);
  if (filters?.sort) params.set("sort", filters.sort);
  if (filters?.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return request<AdminGrievance[]>(`/admin/grievances${qs ? `?${qs}` : ""}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function getAdminAnalytics(
  accessToken: string,
  dates?: { start_date?: string; end_date?: string }
): Promise<AdminAnalytics> {
  const params = new URLSearchParams();
  if (dates?.start_date) params.set("start_date", dates.start_date);
  if (dates?.end_date) params.set("end_date", dates.end_date);
  const qs = params.toString();
  return request<AdminAnalytics>(`/admin/analytics${qs ? `?${qs}` : ""}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function listAdminCitizens(accessToken: string): Promise<CitizenRecord[]> {
  return request<CitizenRecord[]>("/admin/citizens", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function createDepartment(
  accessToken: string,
  payload: { code: string; name: string; description?: string }
): Promise<Department> {
  return request<Department>("/admin/departments", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function updateDepartment(
  accessToken: string,
  deptId: string,
  payload: { name?: string; description?: string }
): Promise<Department> {
  return request<Department>(`/admin/departments/${encodeURIComponent(deptId)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function deleteDepartment(
  accessToken: string,
  deptId: string
): Promise<{ message: string; id: string }> {
  return request<{ message: string; id: string }>(
    `/admin/departments/${encodeURIComponent(deptId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
}

export function registerAdminAccount(
  accessToken: string,
  payload: {
    full_name?: string;
    email: string;
    password?: string;
    role: "admin" | "department_staff";
    department_id?: string | null;
  }
): Promise<{
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "department_staff";
  department_id: string | null;
  message: string;
}> {
  return request("/admin/register", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}
