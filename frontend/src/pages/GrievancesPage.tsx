import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  BrainCircuit,
  Calendar,
  Edit3,
  Eye,
  FilePlus2,
  Folder,
  MapPin,
  Search,
  Trash2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  correctGrievanceClassification,
  deleteGrievance,
  getGrievanceById,
  listDepartments,
  listGrievances,
  updateGrievance,
} from "../lib/api";
import type {
  Department,
  Grievance,
  GrievanceDetail,
  GrievancePriority,
  GrievanceStatus,
} from "../types/grievance";

const CATEGORIES = [
  "Water Supply",
  "Electricity",
  "Road & Transportation",
  "Sanitation",
  "Healthcare",
  "Education",
  "Public Safety",
  "Other",
];

const EDITABLE_STATUSES = new Set<GrievanceStatus>(["submitted", "under_review"]);

export function GrievancesPage() {
  const { session, role } = useAuth();
  const { showError, showSuccess } = useToast();
  const isAdminOrStaff = role === "admin" || role === "department_staff";

  const [grievances, setGrievances] = useState<Grievance[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [statusFilter, setStatusFilter] = useState<GrievanceStatus | "">("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [selectedDetail, setSelectedDetail] = useState<GrievanceDetail | null>(null);
  const [editing, setEditing] = useState<Grievance | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editDepartmentId, setEditDepartmentId] = useState("");
  const [editPriority, setEditPriority] = useState<GrievancePriority>("medium");
  const [savingEdit, setSavingEdit] = useState(false);

  const [aiCorrecting, setAiCorrecting] = useState<Grievance | null>(null);
  const [overrideCategory, setOverrideCategory] = useState("");
  const [overridePriority, setOverridePriority] = useState<GrievancePriority>("medium");
  const [overrideDepartmentId, setOverrideDepartmentId] = useState("");
  const [overrideSummary, setOverrideSummary] = useState("");
  const [overrideComment, setOverrideComment] = useState("");
  const [savingOverride, setSavingOverride] = useState(false);

  const fetchGrievances = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    try {
      const items = await listGrievances(session.access_token, {
        status: statusFilter,
        search,
      });
      setGrievances(items);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to load grievances.");
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, statusFilter, search, showError]);

  useEffect(() => {
    void fetchGrievances();
  }, [fetchGrievances]);

  useEffect(() => {
    void listDepartments()
      .then(setDepartments)
      .catch(() => {});
  }, []);

  async function handleViewDetail(id: string) {
    if (!session?.access_token) return;
    try {
      const detail = await getGrievanceById(session.access_token, id);
      setSelectedDetail(detail);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to load grievance details.");
    }
  }

  function startEdit(item: Grievance) {
    setEditing(item);
    setEditTitle(item.title);
    setEditDescription(item.description);
    setEditCategory(item.category);
    setEditLocation(item.location ?? "");
    setEditDepartmentId(item.department_id ?? "");
    setEditPriority(item.priority);
  }

  function startAICorrection(item: Grievance) {
    setAiCorrecting(item);
    setOverrideCategory(item.category);
    setOverridePriority(item.priority);
    setOverrideDepartmentId(item.department_id ?? "");
    setOverrideSummary(item.ai_summary ?? "");
    setOverrideComment("");
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing || !session?.access_token) return;

    if (editTitle.trim().length < 3) {
      showError("Title must be at least 3 characters.");
      return;
    }
    if (editDescription.trim().length < 10) {
      showError("Description must be at least 10 characters.");
      return;
    }
    if (editLocation.trim().length < 3) {
      showError("Location must be at least 3 characters.");
      return;
    }

    setSavingEdit(true);
    try {
      await updateGrievance(session.access_token, editing.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        category: editCategory,
        location: editLocation.trim(),
        department_id: editDepartmentId || null,
        priority: editPriority,
      });
      showSuccess("Grievance updated successfully.");
      setEditing(null);
      await fetchGrievances();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to update grievance.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSaveOverride(event: FormEvent) {
    event.preventDefault();
    if (!aiCorrecting || !session?.access_token) return;

    setSavingOverride(true);
    try {
      await correctGrievanceClassification(session.access_token, aiCorrecting.id, {
        category: overrideCategory,
        priority: overridePriority,
        department_id: overrideDepartmentId || null,
        ai_summary: overrideSummary.trim() || undefined,
        comment: overrideComment.trim() || undefined,
      });
      showSuccess("AI prediction corrected successfully.");
      setAiCorrecting(null);
      await fetchGrievances();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to save AI correction.");
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleWithdraw(item: Grievance) {
    if (!session?.access_token) return;
    if (!window.confirm(`Withdraw grievance ${item.tracking_code}? This action cannot be undone.`)) {
      return;
    }

    try {
      const res = await deleteGrievance(session.access_token, item.id);
      showSuccess(res.message);
      if (selectedDetail?.id === item.id) {
        setSelectedDetail(null);
      }
      await fetchGrievances();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to withdraw grievance.");
    }
  }

  const totalCount = grievances.length;
  const openCount = grievances.filter((g) => g.status === "submitted" || g.status === "under_review").length;
  const inProgressCount = grievances.filter((g) => g.status === "in_progress").length;
  const resolvedCount = grievances.filter((g) => g.status === "resolved").length;

  return (
    <section className="wide-card">
      <div className="section-header">
        <div>
          <h1 className="card-title">{isAdminOrStaff ? "Grievance Management & AI Review" : "My Grievances"}</h1>
          <p className="card-subtitle" style={{ marginBottom: 0 }}>
            {isAdminOrStaff
              ? "Review grievances, inspect AI classifications, and correct predictions where needed."
              : "Track complaint status, review AI classification summaries, or update pending reports."}
          </p>
        </div>
        <Link className="btn" to="/submit">
          <FilePlus2 size={16} />
          Submit Grievance
        </Link>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Total</div>
          <div className="kpi-value">{totalCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Pending Review</div>
          <div className="kpi-value">{openCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">In Progress</div>
          <div className="kpi-value">{inProgressCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Resolved</div>
          <div className="kpi-value">{resolvedCount}</div>
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-search-wrap">
          <Search size={16} className="input-icon" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by tracking ID, title, category, or location..."
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as GrievanceStatus | "")}
        >
          <option value="">All Statuses</option>
          <option value="submitted">Submitted</option>
          <option value="under_review">Under Review</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading ? (
        <p>Loading grievances...</p>
      ) : grievances.length === 0 ? (
        <div className="info-box">
          No grievances found. <Link className="text-link" to="/submit">Submit your first grievance</Link>.
        </div>
      ) : (
        <div className="grievance-list">
          {grievances.map((item) => {
            const canModify = EDITABLE_STATUSES.has(item.status);
            return (
              <article key={item.id} className="grievance-item">
                <div className="grievance-item-top">
                  <div>
                    <code className="tracking-chip">{item.tracking_code}</code>
                    <h3 className="grievance-item-title">{item.title}</h3>
                  </div>
                  <div className="badge-row">
                    <span className={`badge status-${item.status}`}>
                      {item.status.replace("_", " ")}
                    </span>
                    <span className={`badge priority-${item.priority}`}>{item.priority}</span>
                  </div>
                </div>

                <p className="grievance-item-desc">{item.description}</p>

                {item.ai_summary && (
                  <p className="ai-card-summary">
                    <strong>AI Summary:</strong> {item.ai_summary}
                    {typeof item.ai_confidence === "number" && (
                      <span> ({Math.round(item.ai_confidence * 100)}% confidence)</span>
                    )}
                  </p>
                )}

                <div className="grievance-meta">
                  <span>
                    <Folder size={13} /> {item.category}
                  </span>
                  {item.department_name && <span>Dept: {item.department_name}</span>}
                  {item.location && (
                    <span>
                      <MapPin size={13} /> {item.location}
                    </span>
                  )}
                  <span>
                    <Calendar size={13} /> {new Date(item.created_at).toLocaleDateString()}
                  </span>
                </div>

                <div className="grievance-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleViewDetail(item.id)}
                  >
                    <Eye size={14} />
                    View Details
                  </button>
                  {canModify && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(item)}
                      >
                        <Edit3 size={14} />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void handleWithdraw(item)}
                      >
                        <Trash2 size={14} />
                        Withdraw
                      </button>
                    </>
                  )}
                  {isAdminOrStaff && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => startAICorrection(item)}
                    >
                      <BrainCircuit size={14} />
                      Correct AI Prediction
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedDetail && (
        <div className="modal-backdrop" onClick={() => setSelectedDetail(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="section-header">
              <div>
                <code className="tracking-chip">{selectedDetail.tracking_code}</code>
                <h2 style={{ margin: "0.4rem 0 0" }}>{selectedDetail.title}</h2>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedDetail(null)}
              >
                Close
              </button>
            </div>

            <p>{selectedDetail.description}</p>
            <div className="grievance-meta" style={{ marginBottom: "1rem" }}>
              <span>Status: {selectedDetail.status.replace("_", " ")}</span>
              <span>Priority: {selectedDetail.priority}</span>
              <span>Category: {selectedDetail.category}</span>
              {selectedDetail.department_name && (
                <span>Department: {selectedDetail.department_name}</span>
              )}
              {selectedDetail.location && <span>Location: {selectedDetail.location}</span>}
            </div>

            {selectedDetail.ai_summary && (
              <div className="ai-preview-card" style={{ marginBottom: "1rem" }}>
                <strong>AI Analysis</strong>
                <p style={{ margin: "0.35rem 0 0" }}>{selectedDetail.ai_summary}</p>
                <div className="grievance-meta" style={{ marginTop: "0.45rem" }}>
                  {selectedDetail.ai_category && <span>AI Category: {selectedDetail.ai_category}</span>}
                  {selectedDetail.ai_priority && <span>AI Priority: {selectedDetail.ai_priority}</span>}
                  {typeof selectedDetail.ai_confidence === "number" && (
                    <span>Confidence: {Math.round(selectedDetail.ai_confidence * 100)}%</span>
                  )}
                  {selectedDetail.ai_model && <span>Model: {selectedDetail.ai_model}</span>}
                </div>
              </div>
            )}

            {selectedDetail.attachment_url && (
              <p>
                <a
                  className="text-link"
                  href={selectedDetail.attachment_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  View Attached Document / Image
                </a>
              </p>
            )}

            <h3>Status Timeline</h3>
            <ul className="timeline-list">
              {selectedDetail.updates.map((u) => (
                <li key={u.id}>
                  <strong>{u.status.replace("_", " ")}</strong> — {u.comment} (
                  {new Date(u.created_at).toLocaleString()})
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>Edit Grievance ({editing.tracking_code})</h2>
            <form onSubmit={handleSaveEdit} noValidate>
              <div className="form-group">
                <label htmlFor="edit-title">Complaint Title</label>
                <input
                  id="edit-title"
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="edit-description">Detailed Description</label>
                <textarea
                  id="edit-description"
                  rows={4}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  required
                />
              </div>

              <div className="form-grid">
                <div className="form-group">
                  <label htmlFor="edit-category">Category</label>
                  <select
                    id="edit-category"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="edit-department">Department</label>
                  <select
                    id="edit-department"
                    value={editDepartmentId}
                    onChange={(e) => setEditDepartmentId(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="edit-priority">Priority</label>
                  <select
                    id="edit-priority"
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as GrievancePriority)}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="edit-location">Location</label>
                  <input
                    id="edit-location"
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={savingEdit}>
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {aiCorrecting && (
        <div className="modal-backdrop" onClick={() => setAiCorrecting(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>
              Correct AI Prediction ({aiCorrecting.tracking_code})
            </h2>
            <form onSubmit={handleSaveOverride} noValidate>
              <div className="form-grid">
                <div className="form-group">
                  <label htmlFor="override-category">Category</label>
                  <select
                    id="override-category"
                    value={overrideCategory}
                    onChange={(e) => setOverrideCategory(e.target.value)}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="override-priority">Priority</label>
                  <select
                    id="override-priority"
                    value={overridePriority}
                    onChange={(e) => setOverridePriority(e.target.value as GrievancePriority)}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="override-department">Department</label>
                <select
                  id="override-department"
                  value={overrideDepartmentId}
                  onChange={(e) => setOverrideDepartmentId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="override-summary">AI Summary</label>
                <textarea
                  id="override-summary"
                  rows={2}
                  value={overrideSummary}
                  onChange={(e) => setOverrideSummary(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="override-comment">Correction Note (Optional)</label>
                <input
                  id="override-comment"
                  type="text"
                  value={overrideComment}
                  onChange={(e) => setOverrideComment(e.target.value)}
                  placeholder="Reason for overriding AI prediction"
                />
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAiCorrecting(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={savingOverride}>
                  {savingOverride ? "Saving..." : "Save Override"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
