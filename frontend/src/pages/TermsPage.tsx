import { Link } from "react-router-dom";

export function TermsPage() {
  return (
    <section className="wide-card">
      <h1 className="card-title">Terms and Conditions</h1>
      <p className="card-subtitle">
        AI-Powered Smart Public Grievance &amp; Resolution Tracking System
      </p>

      <div>
        <h3>1. Acceptance of Terms</h3>
        <p>
          By registering and using this platform, you agree to provide accurate contact and
          grievance information and to use the service responsibly for legitimate civic issues.
        </p>

        <h3>2. Account &amp; Data Privacy</h3>
        <p>
          Your name, email address, and optional phone number are stored securely via Supabase and
          used solely for authentication, grievance tracking, and resolution updates.
        </p>

        <h3>3. Acceptable Use</h3>
        <p>
          Users must not submit spam, abusive content, or fabricated complaints. Submissions may be
          categorized and prioritized automatically using AI tools for faster department routing.
        </p>

        <h3>4. Updates to Terms</h3>
        <p>
          These terms may be updated as new features are added to the system. Continued use of the
          platform indicates acceptance of any updates.
        </p>
      </div>

      <div className="auth-links-row" style={{ marginTop: "1.75rem" }}>
        <Link className="btn" to="/register">
          Back to Registration
        </Link>
        <Link className="text-link" to="/">
          Go to Login
        </Link>
      </div>
    </section>
  );
}
