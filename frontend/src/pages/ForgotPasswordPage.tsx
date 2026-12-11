import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, Send } from "lucide-react";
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

  useEffect(() => {
    function handleResetComplete() {
      showSuccess("Password changed successfully! Please login with your new password.");
      navigate("/", { replace: true });
    }

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(PASSWORD_RESET_CHANNEL);
      channel.onmessage = (event) => {
        if (event.data === "completed") {
          handleResetComplete();
        }
      };
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === PASSWORD_RESET_STORAGE_KEY && event.newValue) {
        handleResetComplete();
      }
    }

    window.addEventListener("storage", handleStorage);
    return () => {
      channel?.close();
      window.removeEventListener("storage", handleStorage);
    };
  }, [navigate, showSuccess]);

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

        {emailSent && (
          <div className="info-box">
            Reset link sent to <strong>{email.trim().toLowerCase()}</strong>. Once you change your
            password on the link page, this page will automatically return to Login.
          </div>
        )}

        <button className="btn btn-full" type="submit" disabled={loading || !isSupabaseConfigured}>
          <Send size={15} />
          {loading
            ? "Sending..."
            : emailSent
              ? "Resend Reset Email"
              : "Send Password Reset Link"}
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
