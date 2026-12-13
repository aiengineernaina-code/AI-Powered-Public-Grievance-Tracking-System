import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Mail } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordInput } from "../components/PasswordInput";
import { useToast } from "../context/ToastContext";
import { getCurrentUserProfile } from "../lib/api";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

export function LoginPage() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError("Please enter a valid email address.");
      return;
    }

    if (!password) {
      showError("Please enter your password.");
      return;
    }

    if (!supabase) {
      showError("Supabase is not configured. Add credentials to frontend/.env.");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("email not confirmed")) {
          showError("Your email is not verified yet. Please check your inbox and confirm your email.");
          return;
        }

        showError("Invalid email or password. Please check your credentials or reset your password.");
        return;
      }

      const token = data.session?.access_token;
      const profile = token ? await getCurrentUserProfile(token) : null;
      if (profile?.role === "admin" || profile?.role === "department_staff") {
        showSuccess("Signed in to the Administrator Portal.");
        navigate("/admin", { replace: true });
        return;
      }
      if (profile?.role !== "citizen") {
        await supabase.auth.signOut();
        showError("Your account role could not be verified. Please contact an administrator.");
        return;
      }

      showSuccess("Login successful! Welcome.");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      showError(err instanceof Error ? err.message : "Unable to sign in right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <h1 className="card-title">Sign In</h1>
      <p className="card-subtitle">
        Sign in with your account. Your database role determines whether you open the citizen workspace or administrator portal.
      </p>

      {!isSupabaseConfigured && (
        <div className="banner-warning">
          Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
          <code>frontend/.env</code> to enable authentication.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="login-email">
            Email Address
          </label>
          <div className="input-with-icon">
            <Mail size={16} className="input-icon" />
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
              autoComplete="email"
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="login-password">Password</label>
          <PasswordInput
            id="login-password"
            value={password}
            onChange={setPassword}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />
        </div>

        <div className="auth-links-row" style={{ marginTop: "0.25rem", marginBottom: "1.15rem" }}>
          <span>
            New here?{" "}
            <Link className="text-link" to="/register">
              Create Account
            </Link>
          </span>
          <Link className="text-link" to="/forgot-password">
            Forgot password?
          </Link>
        </div>

        <button
          className="btn btn-full"
          type="submit"
          disabled={loading || !isSupabaseConfigured}
        >
          {loading ? "Signing In..." : "Sign In"}
          {!loading && <ArrowRight size={16} />}
        </button>
      </form>
    </AuthLayout>
  );
}
