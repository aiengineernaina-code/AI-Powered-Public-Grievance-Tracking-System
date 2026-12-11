import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, KeyRound, Lock, Mail } from "lucide-react";
import { useToast } from "../context/ToastContext";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
  PASSWORD_RESET_CHANNEL,
  PASSWORD_RESET_STORAGE_KEY,
} from "./ForgotPasswordPage";

export function ResetPasswordPage() {
  const { showError, showSuccess } = useToast();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resendEmail, setResendEmail] = useState("");
  const [ready, setReady] = useState(false);
  const [checkingLink, setCheckingLink] = useState(true);
  const [changed, setChanged] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setCheckingLink(false);
      return;
    }

    let mounted = true;
    const client = supabase;

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const queryParams = new URLSearchParams(window.location.search);
    const urlError =
      hashParams.get("error_description") ?? queryParams.get("error_description");
    if (urlError) {
      showError(decodeURIComponent(urlError.replace(/\+/g, " ")));
    }

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "PASSWORD_RECOVERY" || Boolean(session)) {
        setReady(true);
        setCheckingLink(false);
      }
    });

    void client.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data.session) {
        setReady(true);
      }
      setCheckingLink(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [showError]);

  function notifyMainPagePasswordChanged() {
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(PASSWORD_RESET_CHANNEL);
      channel.postMessage("completed");
      channel.close();
    }
    try {
      localStorage.setItem(PASSWORD_RESET_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors in restricted browser modes
    }
  }

  async function handleUpdatePassword(event: FormEvent) {
    event.preventDefault();

    if (newPassword.length < 6) {
      showError("New password must be at least 6 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      showError("Password and Confirm Password do not match.");
      return;
    }

    if (!supabase) {
      showError("Supabase is not configured.");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        showError(error.message);
        return;
      }

      await supabase.auth.signOut();
      notifyMainPagePasswordChanged();
      setChanged(true);
      showSuccess("Password changed successfully! You may leave this page.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to update password.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendEmail(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = resendEmail.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError("Please enter a valid email address to resend the reset link.");
      return;
    }

    if (!supabase) {
      showError("Supabase is not configured.");
      return;
    }

    setResending(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        showError(error.message);
        return;
      }
      showSuccess("A new password reset link has been sent to your email.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to resend reset email.");
    } finally {
      setResending(false);
    }
  }

  if (changed) {
    return (
      <section className="auth-card">
        <div className="success-box">
          <CheckCircle2 size={36} style={{ marginBottom: "0.5rem" }} />
          <h1 className="card-title">Password Updated</h1>
          <p>
            Your password has been updated successfully. <strong>You may leave this page.</strong>
          </p>
          <p style={{ marginBottom: 0 }}>
            <Link className="text-link" to="/">
              Return to Login Page
            </Link>
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="auth-card">
      <h1 className="card-title">Set New Password</h1>
      <p className="card-subtitle">Choose a strong new password for your account.</p>

      {!isSupabaseConfigured && (
        <div className="banner-warning">
          Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
          <code>frontend/.env</code>.
        </div>
      )}

      {checkingLink ? (
        <p>Verifying reset link...</p>
      ) : ready ? (
        <form onSubmit={handleUpdatePassword} noValidate>
          <div className="form-group">
            <label htmlFor="new-password">New Password</label>
            <div className="input-with-icon">
              <Lock size={16} className="input-icon" />
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete="new-password"
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="confirm-new-password">Confirm New Password</label>
            <div className="input-with-icon">
              <Lock size={16} className="input-icon" />
              <input
                id="confirm-new-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                required
              />
            </div>
          </div>

          <button className="btn btn-full" type="submit" disabled={loading}>
            <KeyRound size={16} />
            {loading ? "Updating Password..." : "Change Password"}
          </button>
        </form>
      ) : (
        <div>
          <div className="banner-warning">
            This password reset link is invalid or has expired. Request a new reset email below.
          </div>

          <form onSubmit={handleResendEmail} noValidate>
            <div className="form-group">
              <label htmlFor="resend-email">Email Address</label>
              <div className="input-with-icon">
                <Mail size={16} className="input-icon" />
                <input
                  id="resend-email"
                  type="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </div>

            <button
              className="btn btn-full"
              type="submit"
              disabled={resending || !isSupabaseConfigured}
            >
              {resending ? "Resending..." : "Resend Reset Email"}
            </button>
          </form>
        </div>
      )}

      <div className="auth-links">
        <Link className="text-link" to="/">
          Back to Login
        </Link>
      </div>
    </section>
  );
}
