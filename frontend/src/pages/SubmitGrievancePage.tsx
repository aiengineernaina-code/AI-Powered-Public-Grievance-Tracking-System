import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  BrainCircuit,
  FileText,
  MapPin,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  classifyGrievance,
  createGrievance,
  uploadGrievanceAttachment,
} from "../lib/api";
import type { ClassificationPreview } from "../types/grievance";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_OR_EXT = /\.(jpg|jpeg|png|webp|pdf|doc|docx)$/i;

export function SubmitGrievancePage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { showError, showSuccess } = useToast();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<ClassificationPreview | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  function clearAttachment() {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(null);
    setFile(null);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) {
      clearAttachment();
      return;
    }

    if (!ALLOWED_MIME_OR_EXT.test(selected.name)) {
      showError("Unsupported file type. Please choose JPG, PNG, WEBP, PDF, DOC, or DOCX.");
      event.target.value = "";
      return;
    }

    if (selected.size > MAX_FILE_BYTES) {
      showError("Attachment must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }

    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setFile(selected);
    setImagePreviewUrl(selected.type.startsWith("image/") ? URL.createObjectURL(selected) : null);
  }

  async function handleAutoClassify() {
    if (title.trim().length < 3 || description.trim().length < 10) {
      showError("Enter a title (min 3 chars) and description (min 10 chars) to run AI classification.");
      return;
    }

    setClassifying(true);
    try {
      const prediction = await classifyGrievance(title.trim(), description.trim());
      setAiPreview(prediction);
      showSuccess(
        `AI classified as "${prediction.category}" (${prediction.priority} priority, ${Math.round(prediction.confidence * 100)}% confidence).`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : "Could not run AI classification.");
    } finally {
      setClassifying(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedLoc = location.trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 200) {
      showError("Complaint title must be between 3 and 200 characters.");
      return;
    }
    if (trimmedDesc.length < 10 || trimmedDesc.length > 5000) {
      showError("Detailed description must be between 10 and 5000 characters.");
      return;
    }
    if (trimmedLoc.length < 3 || trimmedLoc.length > 255) {
      showError("Location must be between 3 and 255 characters.");
      return;
    }
    if (!session?.access_token) {
      showError("You must be signed in to submit a grievance.");
      navigate("/login", { replace: true });
      return;
    }

    setSubmitting(true);
    try {
      let attachmentUrl: string | null = null;
      if (file) {
        const uploaded = await uploadGrievanceAttachment(session.access_token, file);
        attachmentUrl = uploaded.attachment_url;
      }

      const created = await createGrievance(session.access_token, {
        title: trimmedTitle,
        description: trimmedDesc,
        location: trimmedLoc,
        attachment_url: attachmentUrl,
      });

      showSuccess(`Grievance submitted! Tracking ID: ${created.tracking_code}`);
      navigate("/grievances", { replace: true });
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to submit grievance.");
    } finally {
      setSubmitting(false);
    }
  }

  const confidencePct = aiPreview ? Math.round(aiPreview.confidence * 100) : 0;

  return (
    <section className="wide-card">
      <div className="section-header" style={{ marginBottom: "1rem" }}>
        <div>
          <span className="badge" style={{ marginBottom: "0.5rem" }}>
            <Sparkles size={12} /> AI-Assisted Submission
          </span>
          <h1 className="card-title">Submit a Public Grievance</h1>
          <p className="card-subtitle" style={{ marginBottom: 0 }}>
            Complete the structured sections below. A unique tracking ID is generated upon submission.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        {/* Complaint Information */}
        <div className="form-section-card">
          <h3 className="form-section-title">
            <FileText size={16} /> Complaint Information
          </h3>
          <div className="form-group">
            <label htmlFor="grievance-title">Complaint Title *</label>
            <input
              id="grievance-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Broken water pipeline near Central Market"
              maxLength={200}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="grievance-description">Detailed Description *</label>
            <textarea
              id="grievance-description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue clearly, how long it has persisted, and its impact..."
              maxLength={5000}
              required
            />
          </div>
        </div>

        {/* Location Information */}
        <div className="form-section-card">
          <h3 className="form-section-title">
            <MapPin size={16} /> Location Information
          </h3>
          <div className="form-group">
            <label htmlFor="grievance-location">Location / Address *</label>
            <input
              id="grievance-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Ward 12, Sector 4, Main Street"
              maxLength={255}
              required
            />
          </div>
        </div>

        {/* Supporting Documents */}
        <div className="form-section-card">
          <h3 className="form-section-title">
            <UploadCloud size={16} /> Supporting Documents (Optional)
          </h3>
          <div className="dropzone">
            <div className="dropzone-info">
              <UploadCloud size={20} />
              <span>Attach JPG, PNG, WEBP, PDF, DOC, or DOCX (max 5 MB)</span>
            </div>
            <input
              id="grievance-attachment"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx"
              onChange={handleFileChange}
            />
          </div>
          {file && (
            <div>
              <div className="file-chip">
                <span>
                  Selected: <strong>{file.name}</strong> ({Math.ceil(file.size / 1024)} KB)
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={clearAttachment}
                >
                  <Trash2 size={14} />
                  Remove
                </button>
              </div>
              {imagePreviewUrl && (
                <img
                  src={imagePreviewUrl}
                  alt="Attachment preview"
                  className="image-preview-thumb"
                />
              )}
            </div>
          )}
        </div>

        {/* AI Classification Preview */}
        <div className="form-section-card">
          <h3 className="form-section-title">
            <BrainCircuit size={16} /> AI Classification Preview
          </h3>
          {classifying ? (
            <div>
              <div className="skeleton-line" style={{ width: "60%" }} />
              <div className="skeleton-line" style={{ width: "90%" }} />
            </div>
          ) : aiPreview ? (
            <div className="ai-preview-card" style={{ marginTop: 0 }}>
              <div className="ai-preview-header">
                <strong>Predicted Classification</strong>
                <span className="badge">Confidence: {confidencePct}%</span>
              </div>

              <div className="ai-confidence-track" aria-label={`Confidence ${confidencePct}%`}>
                <div className="ai-confidence-fill" style={{ width: `${confidencePct}%` }} />
              </div>

              <div className="grievance-meta" style={{ margin: "0.4rem 0 0.5rem" }}>
                <span>
                  <strong>Category:</strong> {aiPreview.category}
                </span>
                <span>
                  <strong>Priority:</strong> {aiPreview.priority}
                </span>
                <span>
                  <strong>Suggested Dept:</strong> {aiPreview.suggested_department}
                </span>
                <span>
                  <strong>Model:</strong> {aiPreview.model_used}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "0.9rem" }}>
                <strong>AI Summary:</strong> {aiPreview.summary}
              </p>
              {aiPreview.low_confidence && aiPreview.confidence_warning && (
                <div className="banner-warning" style={{ marginTop: "0.65rem", marginBottom: 0 }}>
                  {aiPreview.confidence_warning}
                </div>
              )}
              {aiPreview.used_fallback && aiPreview.fallback_reason && (
                <p className="ai-fallback-note">{aiPreview.fallback_reason}</p>
              )}
            </div>
          ) : (
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9rem" }}>
              Click <strong>AI Auto-Classify</strong> below to automatically predict category,
              department, priority, confidence, and summary.
            </p>
          )}
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleAutoClassify}
            disabled={classifying || submitting}
          >
            <BrainCircuit size={16} />
            {classifying ? "Analyzing with AI..." : "AI Auto-Classify"}
          </button>
          <button className="btn" type="submit" disabled={submitting}>
            <Send size={15} />
            {submitting ? "Submitting..." : "Submit Grievance"}
          </button>
        </div>
      </form>
    </section>
  );
}
