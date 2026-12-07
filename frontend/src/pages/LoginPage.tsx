import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useToast } from "../context/ToastContext";
import { checkEmailExists } from "../lib/api";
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
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("email not confirmed")) {
          showError("Your email is not verified yet. Please check your inbox and confirm your email.");
          return;
        }

        const exists = await checkEmailExists(trimmedEmail);
        if (exists === false) {
          showError("User is not registered. Please register first or try with a different email.");
        } else if (exists === true) {
          showError("Incorrect password. Please change your password using Forgot Password.");
        } else {
          showError("Invalid login credentials. Please check your email or reset your password.");
        }
        return;
      }

      showSuccess("Login successful! Welcome.");
      navigate("/home", { replace: true });
    } catch (err) {
      showError(err instanceof Error ? err.message : "Unable to sign in right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="auth-card">
      <h1 className="card-title">Login</h1>
      <p className="card-subtitle">Sign in to access the Public Grievance Tracking System.</p>

      {!isSupabaseConfigured && (
        <div className="banner-warning">
          Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
          <code>frontend/.env</code> to enable authentication.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />
        </div>

        <button className="btn btn-full" type="submit" disabled={loading || !isSupabaseConfigured}>
          {loading ? "Signing In..." : "Login"}
        </button>
      </form>

      <div className="auth-links-row">
        <Link className="text-link" to="/register">
          Create new account (Register)
        </Link>
        <Link className="text-link" to="/forgot-password">
          Forgot Password?
        </Link>
      </div>
    </section>
  );
}
