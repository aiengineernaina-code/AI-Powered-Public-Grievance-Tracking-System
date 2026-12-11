import { Link } from "react-router-dom";
import { ArrowRight, FilePlus2, ListChecks, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function HomePage() {
  const { user, role } = useAuth();

  return (
    <div style={{ width: "100%" }}>
      <section className="portal-hero">
        <div>
          <span className="showcase-pill">
            <Sparkles size={13} /> Citizen &amp; Department Portal ({role.replace("_", " ")})
          </span>
          <h1>Welcome to CivicPulse AI</h1>
          <p>
            Signed in as <strong>{user?.email}</strong>. Register public grievances, run AI
            classification, and monitor resolution progress.
          </p>
        </div>

        <Link className="btn" to="/submit">
          <FilePlus2 size={16} />
          New Grievance
        </Link>
      </section>

      <div className="portal-grid">
        <Link className="portal-card" to="/submit">
          <span className="portal-card-icon">
            <FilePlus2 size={22} />
          </span>
          <h3>Submit a Grievance</h3>
          <p>
            File a new civic complaint with location, department, priority, supporting files, and
            instant AI/NLP classification.
          </p>
          <span className="text-link" style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
            Open submission form <ArrowRight size={15} />
          </span>
        </Link>

        <Link className="portal-card" to="/grievances">
          <span className="portal-card-icon">
            <ListChecks size={22} />
          </span>
          <h3>My Grievances &amp; Tracking</h3>
          <p>
            View your submitted complaints, inspect AI summaries and confidence scores, edit
            pending reports, or withdraw issues.
          </p>
          <span className="text-link" style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
            View grievance tracker <ArrowRight size={15} />
          </span>
        </Link>
      </div>
    </div>
  );
}
