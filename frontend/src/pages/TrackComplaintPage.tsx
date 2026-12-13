import { useState, type FormEvent } from "react";
import { SearchCheck } from "lucide-react";
import { useToast } from "../context/ToastContext";
import { trackGrievance } from "../lib/api";
import type { GrievanceStatus, GrievanceTrackResult } from "../types/grievance";

const TIMELINE_STEPS: { key: GrievanceStatus; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "under_review", label: "Under Review" },
  { key: "in_progress", label: "In Progress" },
  { key: "resolved", label: "Resolved" },
];

export function TrackComplaintPage() {
  const { showError } = useToast();
  const [trackingCode, setTrackingCode] = useState("");
  const [result, setResult] = useState<GrievanceTrackResult | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleTrack(event: FormEvent) {
    event.preventDefault();
    const cleaned = trackingCode.trim().toUpperCase();
    if (!cleaned) {
      showError("Please enter your Grievance Tracking ID (e.g., GRV-20261213-0123456789ABCDEF).");
      return;
    }

    setLoading(true);
    setResult(null);
    try {
      const data = await trackGrievance(cleaned);
      setResult(data);
    } catch (err) {
      showError(err instanceof Error ? err.message : "No grievance found with that tracking ID.");
    } finally {
      setLoading(false);
    }
  }

  const activeStepIndex = result
    ? TIMELINE_STEPS.findIndex((s) => s.key === result.grievance.status)
    : -1;

  return (
    <section className="wide-card">
      <h1 className="card-title">Track Complaint Status</h1>
      <p className="card-subtitle">
        Enter your unique tracking code to view live progress and official remarks.
      </p>

      <form onSubmit={handleTrack} className="filter-bar">
        <div className="filter-search-wrap">
          <SearchCheck size={16} className="input-icon" />
          <input
            type="text"
            value={trackingCode}
            onChange={(e) => setTrackingCode(e.target.value)}
            placeholder="Enter Tracking ID (e.g., GRV-20261213-0123456789ABCDEF)"
          />
        </div>
        <button className="btn" type="submit" disabled={loading}>
          {loading ? "Searching..." : "Track Status"}
        </button>
      </form>

      {result && (
        <div className="form-section-card" style={{ marginTop: "1.25rem" }}>
          <div className="grievance-item-top">
            <div>
              <code className="tracking-chip">{result.grievance.tracking_code}</code>
              <h2 style={{ margin: "0.4rem 0 0.25rem" }}>{result.grievance.title}</h2>
            </div>
            <div className="badge-row">
              <span className={`badge status-${result.grievance.status}`}>
                {result.grievance.status.replace("_", " ")}
              </span>
              <span className={`badge priority-${result.grievance.priority}`}>
                {result.grievance.priority}
              </span>
            </div>
          </div>

          {result.grievance.status !== "rejected" && (
            <div className="status-stepper">
              {TIMELINE_STEPS.map((step, idx) => {
                const cls =
                  idx === activeStepIndex
                    ? "step-pill current"
                    : idx < activeStepIndex
                      ? "step-pill done"
                      : "step-pill";
                return (
                  <div key={step.key} className={cls}>
                    {step.label}
                  </div>
                );
              })}
            </div>
          )}

          <h3>Timeline History</h3>
          <ul className="timeline-list">
            {result.updates.map((u) => (
              <li key={u.id}>
                <strong>{u.status.replace("_", " ")}</strong> — {u.comment} (
                {new Date(u.created_at).toLocaleString()})
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
