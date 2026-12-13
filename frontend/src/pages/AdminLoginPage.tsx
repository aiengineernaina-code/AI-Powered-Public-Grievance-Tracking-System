import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Mail, ShieldAlert } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordInput } from "../components/PasswordInput";
import { useToast } from "../context/ToastContext";
import { getCurrentUserProfile } from "../lib/api";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError("Please enter a valid administrator email address.");
      return;
    }
    if (!password) {
      showError("Please enter your password.");
      return;
    }
    if (!supabase) {
      showError("Supabase is not configured.");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.session?.access_token) {
        showError("Invalid administrator credentials.");
        return;
      }

      const me = await getCurrentUserProfile(data.session.access_token);
      if (!me || (me.role !== "admin" && me.role !== "department_staff")) {
        await supabase.auth.signOut();
        showError("Access denied. Administrator privileges are required for this portal.");
        return;
      }

      showSuccess("Signed in to the Administrator Portal.");
      navigate("/admin", { replace: true });
    } catch (err) {
      showError(err instanceof Error ? err.message : "Unable to authenticate administrator.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <span className="badge" style={{ marginBottom: "0.75rem", width: "fit-content" }}>
        <ShieldAlert size={13} /> Restricted Admin Access
      </span>
      <h1 className="card-title">Administrator Portal</h1>
      <p className="card-subtitle">
        Authorized government &amp; department administrators only.
      </p>

      {!isSupabaseConfigured && (
        <div className="banner-warning">
          Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
          <code>frontend/.env</code>.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="admin-email">Admin Email</label>
          <div className="input-with-icon">
            <Mail size={16} className="input-icon" />
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@civicpulse.gov"
              autoComplete="email"
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="admin-password">Password</label>
          <PasswordInput
            id="admin-password"
            value={password}
            onChange={setPassword}
            placeholder="Enter administrator password"
            autoComplete="current-password"
            required
          />
        </div>

        <button className="btn btn-navy btn-full" type="submit" disabled={loading || !isSupabaseConfigured}>
          {loading ? "Verifying Privileges..." : "Sign In to Admin Portal"}
          {!loading && <ArrowRight size={16} />}
        </button>
      </form>

      <div className="auth-links">
        <Link className="text-link" to="/login">
          Back to Citizen Login
        </Link>
      </div>
    </AuthLayout>
  );
}
