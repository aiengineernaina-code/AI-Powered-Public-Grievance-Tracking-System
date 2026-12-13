import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Mail, ShieldAlert, User } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordInput } from "../components/PasswordInput";
import { useToast } from "../context/ToastContext";
import { checkEmailExists, getCurrentUserProfile } from "../lib/api";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

type LoginMode = "user" | "admin";

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showError, showSuccess } = useToast();

  const initialMode: LoginMode = searchParams.get("role") === "admin" ? "admin" : "user";
  const [loginMode, setLoginMode] = useState<LoginMode>(initialMode);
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

        if (loginMode === "admin") {
          showError("Invalid administrator credentials.");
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

      const token = data.session?.access_token;
      const profile = token ? await getCurrentUserProfile(token) : null;
      const isAdminRole = profile?.role === "admin" || profile?.role === "department_staff";

      if (loginMode === "admin") {
        if (!isAdminRole) {
          await supabase.auth.signOut();
          showError("Access denied. Administrator privileges are required for Admin login.");
          return;
        }
        showSuccess("Signed in to the Administrator Portal.");
        navigate("/admin", { replace: true });
        return;
      }

      if (isAdminRole) {
        await supabase.auth.signOut();
        showError("Administrator accounts must sign in using the Admin option.");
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
      <div
        role="tablist"
        aria-label="Login account type"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "0.4rem",
          padding: "0.3rem",
          borderRadius: "10px",
          background: "var(--surface-muted, #f1f5f9)",
          marginBottom: "1.1rem",
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={loginMode === "user"}
          onClick={() => setLoginMode("user")}
          className={loginMode === "user" ? "btn btn-sm" : "btn btn-secondary btn-sm"}
          style={{ justifyContent: "center", width: "100%" }}
        >
          <User size={15} /> User Login
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={loginMode === "admin"}
          onClick={() => setLoginMode("admin")}
          className={loginMode === "admin" ? "btn btn-navy btn-sm" : "btn btn-secondary btn-sm"}
          style={{ justifyContent: "center", width: "100%" }}
        >
          <ShieldAlert size={15} /> Admin Login
        </button>
      </div>

      <h1 className="card-title">{loginMode === "admin" ? "Admin Login" : "User Login"}</h1>
      <p className="card-subtitle">
        {loginMode === "admin"
          ? "Authorized government & department administrators only."
          : "Sign in to file and track your public grievances."}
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
            {loginMode === "admin" ? "Admin Email" : "Email Address"}
          </label>
          <div className="input-with-icon">
            <Mail size={16} className="input-icon" />
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={loginMode === "admin" ? "admin@civicpulse.gov" : "Enter your email address"}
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
            placeholder={loginMode === "admin" ? "Enter administrator password" : "Enter your password"}
            autoComplete="current-password"
            required
          />
        </div>

        <div className="auth-links-row" style={{ marginTop: "0.25rem", marginBottom: "1.15rem" }}>
          {loginMode === "user" ? (
            <span>
              New here?{" "}
              <Link className="text-link" to="/register">
                Create Account
              </Link>
            </span>
          ) : (
            <span />
          )}
          <Link className="text-link" to="/forgot-password">
            Forgot password?
          </Link>
        </div>

        <button
          className={`btn btn-full ${loginMode === "admin" ? "btn-navy" : ""}`}
          type="submit"
          disabled={loading || !isSupabaseConfigured}
        >
          {loading
            ? loginMode === "admin"
              ? "Verifying Privileges..."
              : "Signing In..."
            : loginMode === "admin"
              ? "Sign In as Admin"
              : "Sign In as User"}
          {!loading && <ArrowRight size={16} />}
        </button>
      </form>
    </AuthLayout>
  );
}
