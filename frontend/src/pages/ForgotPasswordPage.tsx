import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, MailCheck, RefreshCw, Send } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { useToast } from "../context/ToastContext";
import { checkEmailExists } from "../lib/api";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

export const PASSWORD_RESET_CHANNEL = "auth-password-reset";
export const PASSWORD_RESET_STORAGE_KEY = "password_reset_completed";

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();

  const [email, setEmail] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const sentAtRef = useRef<number>(0);

  const handleResetComplete = useCallback(() => {
    showSuccess("Password changed successfully! Please login with your new password.");
    navigate("/", { replace: true });
  }, [navigate, showSuccess]);

  useEffect(() => {
    if (!emailSent) return;

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(PASSWORD_RESET_CHANNEL);
      channel.onmessage = (event) => {
        if (event.data === "completed") {
          handleResetComplete();
        }
      };
    }

    function checkStorageFlag() {
      try {
        const raw = localStorage.getItem(PASSWORD_RESET_STORAGE_KEY);
        if (raw && Number(raw) >= sentAtRef.current) {
          handleResetComplete();
        }
      } catch {
        // Ignore storage errors
      }
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === PASSWORD_RESET_STORAGE_KEY && event.newValue) {
        handleResetComplete();
      }
    }

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", checkStorageFlag);
    const intervalId = window.setInterval(checkStorageFlag, 1000);

    return () => {
      channel?.close();
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", checkStorageFlag);
      window.clearInterval(intervalId);
    };
  }, [emailSent, handleResetComplete]);

  async function sendResetEmail() {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError("Please enter a valid email address.");
      return;
    }

    if (!supabase) {
      showError("Supabase is not configured. Add credentials to frontend/.env.");
      return;
    }

    setLoading(true);
    try {
      const exists = await checkEmailExists(trimmedEmail);
      if (exists === false) {
        showError("User is not registered. Please register first or try with a different email.");
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) {
        showError(error.message);
        return;
      }

      sentAtRef.current = Date.now();
      setEmailSent(true);
      showSuccess("Password reset link sent to your email! Open the link in your inbox to change your password.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to send password reset email.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void sendResetEmail();
  }

  if (emailSent) {
    return (
      <AuthLayout>
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "14px",
              background: "var(--primary-soft)",
              color: "var(--primary)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: "1rem",
            }}
          >
            <MailCheck size={26} />
          </div>
          <h1 className="card-title">Check your email</h1>
          <p className="card-subtitle" style={{ marginBottom: "1.25rem" }}>
            Waiting for password update confirmation...
          </p>

          <div className="info-box" style={{ textAlign: "left" }}>
            Reset link sent to <strong>{email.trim().toLowerCase()}</strong>. Once you change your
            password on the link page, this page will automatically return to Login.
          </div>

          <button
            type="button"
            className="btn btn-full"
            onClick={() => void sendResetEmail()}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {loading ? "Resending..." : "Resend Reset Email"}
          </button>

          <div className="auth-links">
            <Link className="text-link" to="/">
              Back to Login
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="card-title">Reset your password</h1>
      <p className="card-subtitle">
        Enter your registered email address and we will send you a password reset link.
      </p>

      {!isSupabaseConfigured && (
        <div className="banner-warning">
          Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
          <code>frontend/.env</code> to enable password reset emails.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="forgot-email">Registered Email</label>
          <div className="input-with-icon">
            <Mail size={16} className="input-icon" />
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>
        </div>

        <button className="btn btn-full" type="submit" disabled={loading || !isSupabaseConfigured}>
          <Send size={15} />
          {loading ? "Sending..." : "Send Password Reset Link"}
        </button>
      </form>

      <div className="auth-links">
        <Link className="text-link" to="/">
          Back to Login
        </Link>
      </div>
    </AuthLayout>
  );
}
