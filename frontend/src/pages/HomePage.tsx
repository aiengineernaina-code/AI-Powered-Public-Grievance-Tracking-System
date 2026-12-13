import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Hourglass,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { listGrievances } from "../lib/api";
import type { Grievance } from "../types/grievance";

export function HomePage() {
  const { user, session, role } = useAuth();
  const [grievances, setGrievances] = useState<Grievance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    void listGrievances(session.access_token)
      .then(setGrievances)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [session?.access_token]);

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) || user?.email || "Citizen";

  const total = grievances.length;
  const pending = grievances.filter((g) => g.status === "submitted" || g.status === "under_review").length;
  const inProgress = grievances.filter((g) => g.status === "in_progress").length;
  const resolved = grievances.filter((g) => g.status === "resolved").length;
  const recent = grievances.slice(0, 5);

  return (
    <div style={{ width: "100%" }}>
      <section className="portal-hero">
        <div>
          <span className="showcase-pill">
            <Sparkles size={13} /> Citizen Portal ({role.replace("_", " ")})
          </span>
          <h1>Welcome, {displayName}</h1>
          <p>
            Signed in as <strong>{user?.email}</strong>. File new grievances, run AI triage, and
            monitor real-time resolution updates.
          </p>
        </div>

        <Link className="btn" to="/submit">
          <FilePlus2 size={16} />
          Quick Submit Grievance
        </Link>
      </section>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Total Submitted</div>
            <div className="kpi-value">{loading ? "—" : total}</div>
          </div>
          <span className="kpi-icon">
            <FileText size={20} />
          </span>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Pending</div>
            <div className="kpi-value">{loading ? "—" : pending}</div>
          </div>
          <span className="kpi-icon">
            <Hourglass size={20} />
          </span>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">In Progress</div>
            <div className="kpi-value">{loading ? "—" : inProgress}</div>
          </div>
          <span className="kpi-icon">
            <Clock size={20} />
          </span>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Resolved</div>
            <div className="kpi-value">{loading ? "—" : resolved}</div>
          </div>
          <span className="kpi-icon">
            <CheckCircle2 size={20} />
          </span>
        </div>
      </div>

      <section className="wide-card">
        <div className="section-header">
          <div>
            <h2 style={{ margin: 0 }}>Recent Complaints</h2>
            <p className="card-subtitle" style={{ marginBottom: 0 }}>
              Your latest submitted grievances and their current status.
            </p>
          </div>
          <Link className="btn btn-secondary btn-sm" to="/grievances">
            View All Grievances
            <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div>
            <div className="skeleton-line" style={{ width: "100%" }} />
            <div className="skeleton-line" style={{ width: "88%" }} />
            <div className="skeleton-line" style={{ width: "76%" }} />
          </div>
        ) : recent.length === 0 ? (
          <div className="empty-state">
            <FileText size={32} style={{ marginBottom: "0.5rem", opacity: 0.6 }} />
            <p style={{ margin: "0 0 0.85rem" }}>You haven&apos;t submitted any grievances yet.</p>
            <Link className="btn btn-sm" to="/submit">
              Submit Your First Grievance
            </Link>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tracking ID</th>
                  <th>Title</th>
                  <th>Department</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <code className="tracking-chip">{item.tracking_code}</code>
                    </td>
                    <td>
                      <strong>{item.title}</strong>
                    </td>
                    <td>{item.department_name ?? item.category}</td>
                    <td>
                      <span className={`badge priority-${item.priority}`}>{item.priority}</span>
                    </td>
                    <td>
                      <span className={`badge status-${item.status}`}>
                        {item.status.replace("_", " ")}
                      </span>
                    </td>
                    <td>{new Date(item.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
