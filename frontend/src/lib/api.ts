import type {
  ClassificationPreview,
  Grievance,
  GrievancePriority,
  GrievanceTrackResult,
} from "../types/grievance";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed with status ${response.status}`);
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

export function classifyGrievance(title: string, description: string): Promise<ClassificationPreview> {
  return request<ClassificationPreview>("/grievances/classify", {
    method: "POST",
    body: JSON.stringify({ title, description }),
  });
}

export function trackGrievance(trackingCode: string): Promise<GrievanceTrackResult> {
  return request<GrievanceTrackResult>(`/grievances/track/${encodeURIComponent(trackingCode)}`);
}

export function listGrievances(accessToken: string): Promise<Grievance[]> {
  return request<Grievance[]>("/grievances", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function createGrievance(
  accessToken: string,
  payload: {
    title: string;
    description: string;
    location?: string;
    category?: string;
    priority?: GrievancePriority;
  }
): Promise<Grievance> {
  return request<Grievance>("/grievances", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}
