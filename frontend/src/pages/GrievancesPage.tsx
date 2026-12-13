import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  BrainCircuit,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  Folder,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  deleteGrievance,
  classifyGrievance,
  getGrievanceById,
  listDepartments,
  listGrievances,
  updateGrievance,
  uploadGrievanceAttachment,
} from "../lib/api";
import type {
  Department,
  Grievance,
  GrievanceDetail,
  GrievanceStatus,
  ClassificationPreview,
} from "../types/grievance";

const EDITABLE_STATUSES = new Set<GrievanceStatus>(["submitted", "under_review"]);
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_OR_EXT = /\.(jpg|jpeg|png|webp|pdf|doc|docx)$/i;
const TIMELINE_STEPS: { key: GrievanceStatus; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "under_review", label: "Under Review" },
  { key: "in_progress", label: "In Progress" },
  { key: "resolved", label: "Resolved" },
];

export function GrievancesPage() {
  const { session } = useAuth();
  const { showError, showSuccess } = useToast();

  const [grievances, setGrievances] = useState<Grievance[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [statusFilter, setStatusFilter] = useState<GrievanceStatus | "">("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [selectedDetail, setSelectedDetail] = useState<GrievanceDetail | null>(null);
  const [editing, setEditing] = useState<Grievance | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editPreviewUrl, setEditPreviewUrl] = useState<string | null>(null);
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false);
  const [editAiPreview, setEditAiPreview] = useState<ClassificationPreview | null>(null);
  const [classifyingEdit, setClassifyingEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    return () => {
      if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
    };
  }, [editPreviewUrl]);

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
    setEditLocation(item.location ?? "");
    setEditFile(null);
    setEditPreviewUrl(null);
    setRemoveExistingAttachment(false);
    setEditAiPreview(null);
  }

  function handleEditFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) return;
    if (!ALLOWED_MIME_OR_EXT.test(selected.name)) {
      showError("Unsupported file type. Choose JPG, PNG, WEBP, PDF, DOC, or DOCX.");
      event.target.value = "";
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      showError("Attachment must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }
    if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
    setEditFile(selected);
    setEditPreviewUrl(selected.type.startsWith("image/") ? URL.createObjectURL(selected) : null);
    setRemoveExistingAttachment(false);
  }

  async function handleClassifyEdit() {
    if (editTitle.trim().length < 3 || editDescription.trim().length < 10) {
      showError("Enter a title (min 3 chars) and description (min 10 chars) to run AI classification.");
      return;
    }
    setClassifyingEdit(true);
    try {
      setEditAiPreview(await classifyGrievance(editTitle.trim(), editDescription.trim()));
    } catch (err) {
      showError(err instanceof Error ? err.message : "Could not run AI classification.");
    } finally {
      setClassifyingEdit(false);
    }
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
      let attachmentUrl = editing.attachment_url;
      if (editFile) {
        const uploaded = await uploadGrievanceAttachment(session.access_token, editFile);
        attachmentUrl = uploaded.attachment_url;
      } else if (removeExistingAttachment) {
        attachmentUrl = null;
      }
      await updateGrievance(session.access_token, editing.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        location: editLocation.trim(),
        attachment_url: attachmentUrl,
      });
      showSuccess("Grievance updated. AI classification was refreshed from the revised complaint.");
      setEditing(null);
      await fetchGrievances();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to update grievance.");
    } finally {
      setSavingEdit(false);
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

  const visibleGrievances = departmentFilter
    ? grievances.filter((g) => g.department_id === departmentFilter)
    : grievances;

  const activeStepIndex = selectedDetail
    ? TIMELINE_STEPS.findIndex((s) => s.key === selectedDetail.status)
    : -1;

  return (
    <section className="wide-card">
      <div className="section-header">
        <div>
          <h1 className="card-title">My Grievances</h1>
          <p className="card-subtitle" style={{ marginBottom: 0 }}>
            Track complaint status, review AI classification summaries, or update pending reports.
          </p>
        </div>
        <Link className="btn" to="/submit">
          <FilePlus2 size={16} />
          Submit Grievance
        </Link>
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
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
        >
          <option value="">All Departments</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div>
          <div className="skeleton-line" style={{ width: "100%", height: "84px" }} />
          <div className="skeleton-line" style={{ width: "100%", height: "84px" }} />
        </div>
      ) : visibleGrievances.length === 0 ? (
        <div className="empty-state">
          <FileText size={34} style={{ marginBottom: "0.5rem", opacity: 0.6 }} />
          <p style={{ margin: "0 0 0.85rem" }}>No grievances match your filters.</p>
          <Link className="btn btn-sm" to="/submit">
            Submit a Grievance
          </Link>
        </div>
      ) : (
        <div className="grievance-list">
          {visibleGrievances.map((item) => {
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

            {selectedDetail.status === "rejected" ? (
              <div className="banner-warning">
                This grievance was marked as <strong>Rejected</strong>. See official remarks below.
              </div>
            ) : (
              <div className="status-stepper" aria-label="Grievance status progress">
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

            <h3>Status History &amp; Remarks</h3>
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
              <div className="form-section-card">
                <h3 className="form-section-title"><FileText size={16} /> Complaint Information</h3>
                <div className="form-group">
                  <label htmlFor="edit-title">Complaint Title *</label>
                  <input id="edit-title" type="text" value={editTitle} onChange={(e) => { setEditTitle(e.target.value); setEditAiPreview(null); }} maxLength={200} required />
                </div>
                <div className="form-group">
                  <label htmlFor="edit-description">Detailed Description *</label>
                  <textarea id="edit-description" rows={4} value={editDescription} onChange={(e) => { setEditDescription(e.target.value); setEditAiPreview(null); }} maxLength={5000} required />
                </div>
              </div>

              <div className="form-section-card">
                <h3 className="form-section-title"><MapPin size={16} /> Location Information</h3>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="edit-location">Location / Address *</label>
                  <input id="edit-location" type="text" value={editLocation} onChange={(e) => setEditLocation(e.target.value)} maxLength={255} required />
                </div>
              </div>

              <div className="form-section-card">
                <h3 className="form-section-title"><UploadCloud size={16} /> Supporting Documents (Optional)</h3>
                {editing.attachment_url && !removeExistingAttachment && (
                  <div className="file-chip">
                    <a className="text-link" href={editing.attachment_url} target="_blank" rel="noreferrer">View current attachment</a>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRemoveExistingAttachment(true)}>
                      <Trash2 size={14} /> Remove
                    </button>
                  </div>
                )}
                {removeExistingAttachment && <p className="card-subtitle">The current attachment will be removed when you save.</p>}
                <div className="dropzone">
                  <div className="dropzone-info"><UploadCloud size={20} /><span>Attach JPG, PNG, WEBP, PDF, DOC, or DOCX (max 5 MB)</span></div>
                  <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx" onChange={handleEditFileChange} />
                </div>
                {editFile && (
                  <div className="file-chip">
                    <span>Selected: <strong>{editFile.name}</strong> ({Math.ceil(editFile.size / 1024)} KB)</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => { if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl); setEditPreviewUrl(null); setEditFile(null); }}>
                      <Trash2 size={14} /> Remove
                    </button>
                  </div>
                )}
                {editPreviewUrl && <img src={editPreviewUrl} alt="New attachment preview" className="image-preview-thumb" />}
              </div>

              <div className="form-section-card">
                <h3 className="form-section-title"><BrainCircuit size={16} /> AI Classification</h3>
                <p className="card-subtitle">AI classification is refreshed automatically when you save changes to the title or description.</p>
                {editAiPreview && (
                  <div className="ai-preview-card" style={{ marginTop: 0 }}>
                    <div className="ai-preview-header"><strong>Updated prediction preview</strong><span className="badge">Confidence: {Math.round(editAiPreview.confidence * 100)}%</span></div>
                    <div className="grievance-meta" style={{ marginTop: "0.5rem" }}>
                      <span>Category: {editAiPreview.category}</span>
                      <span>Department: {editAiPreview.suggested_department}</span>
                      <span>Priority: {editAiPreview.priority}</span>
                    </div>
                    <p style={{ margin: "0.5rem 0 0" }}><strong>Summary:</strong> {editAiPreview.summary}</p>
                  </div>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleClassifyEdit()} disabled={classifyingEdit}>
                  <Sparkles size={15} /> {classifyingEdit ? "Analyzing..." : "Preview AI Classification"}
                </button>
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={savingEdit || classifyingEdit}>
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
