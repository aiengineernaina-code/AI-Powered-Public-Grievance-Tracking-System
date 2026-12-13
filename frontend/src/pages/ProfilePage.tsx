import { useEffect, useState } from "react";
import { Bell, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { listGrievances } from "../lib/api";
import type { Grievance } from "../types/grievance";

export function ProfilePage() {
  const { user, session, role } = useAuth();
  const [grievances, setGrievances] = useState<Grievance[]>([]);

  useEffect(() => {
    if (!session?.access_token) return;
    void listGrievances(session.access_token)
      .then(setGrievances)
      .catch(() => {});
  }, [session?.access_token]);

  const fullName = (user?.user_metadata?.full_name as string | undefined) || "Citizen";
  const phone = (user?.user_metadata?.phone as string | undefined) || "Not provided";

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <section className="wide-card">
        <div className="section-header" style={{ marginBottom: "1rem" }}>
          <div>
            <h1 className="card-title">Citizen Profile</h1>
            <p className="card-subtitle" style={{ marginBottom: 0 }}>
              Account details and role permissions.
            </p>
          </div>
          <span className="badge">
            <ShieldCheck size={13} /> {role.replace("_", " ")}
          </span>
        </div>

        <div className="form-section-card">
          <div className="grievance-meta" style={{ fontSize: "0.92rem", gap: "1.5rem" }}>
            <span>
              <User size={15} /> <strong>Name:</strong> {fullName}
            </span>
            <span>
              <strong>Email:</strong> {user?.email}
            </span>
            <span>
              <strong>Phone:</strong> {phone}
            </span>
          </div>
        </div>
      </section>

      <section className="wide-card">
        <h2 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Bell size={18} /> Recent Grievance Notifications
        </h2>
        {grievances.length === 0 ? (
          <div className="empty-state">No complaint activity notifications yet.</div>
        ) : (
          <ul className="timeline-list">
            {grievances.slice(0, 8).map((g) => (
              <li key={g.id}>
                <code className="tracking-chip">{g.tracking_code}</code>{" "}
                <strong>{g.title}</strong> is currently{" "}
                <span className={`badge status-${g.status}`}>{g.status.replace("_", " ")}</span>{" "}
                (Updated {new Date(g.updated_at).toLocaleString()})
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
