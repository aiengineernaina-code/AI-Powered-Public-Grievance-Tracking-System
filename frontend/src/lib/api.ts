import type {
  ClassificationPreview,
  Department,
  Grievance,
  GrievanceAICorrectionPayload,
  GrievanceCreatePayload,
  GrievanceDetail,
  GrievanceStatus,
  GrievanceTrackResult,
  GrievanceUpdatePayload,
  UserRole,
} from "../types/grievance";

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
    throw new Error(detail ?? `Request failed with status ${response.status}`);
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
): Promise<{ id: string; email: string; role: UserRole } | null> {
  try {
    return await request<{ id: string; email: string; role: UserRole }>("/auth/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    return null;
  }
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
