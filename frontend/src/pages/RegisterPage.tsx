import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Lock, Mail, Phone, User, UserPlus } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { useToast } from "../context/ToastContext";
import { checkEmailExists } from "../lib/api";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

export function RegisterPage() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2) {
      showError("Please enter your full name (at least 2 characters).");
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError("Please enter a valid email address.");
      return;
    }

    if (trimmedPhone && !/^\+?[0-9\s-]{7,15}$/.test(trimmedPhone)) {
      showError("Please enter a valid phone number or leave it blank.");
      return;
    }

    if (password.length < 6) {
      showError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      showError("Password and Confirm Password do not match.");
      return;
    }

    if (!acceptedTerms) {
      showError("Please accept the Terms and Conditions to register.");
      return;
    }

    if (!supabase) {
      showError("Supabase is not configured. Add credentials to frontend/.env.");
      return;
    }

    setLoading(true);
    try {
      const exists = await checkEmailExists(trimmedEmail);
      if (exists === true) {
        showError("User already exists with this email. Please login instead.");
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
            phone: trimmedPhone || null,
          },
        },
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
          showError("User already exists with this email. Please login instead.");
        } else {
          showError(error.message);
        }
        return;
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        showError("User already exists with this email. Please login instead.");
        return;
      }

      if (data.session) {
        showSuccess("Registration successful! Welcome.");
        navigate("/home", { replace: true });
      } else {
        showSuccess("Registration successful! Please check your email to verify your account, then login.");
        navigate("/", { replace: true });
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <h1 className="card-title">Create account</h1>
      <p className="card-subtitle">Register to submit and track public grievances.</p>

      {!isSupabaseConfigured && (
        <div className="banner-warning">
          Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
          <code>frontend/.env</code> to enable registration.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="reg-name">Full Name</label>
          <div className="input-with-icon">
            <User size={16} className="input-icon" />
            <input
              id="reg-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter your full name"
              autoComplete="name"
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="reg-email">Email Address</label>
          <div className="input-with-icon">
            <Mail size={16} className="input-icon" />
            <input
              id="reg-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="reg-phone">Phone No. (Optional)</label>
          <div className="input-with-icon">
            <Phone size={16} className="input-icon" />
            <input
              id="reg-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +91 9876543210"
              autoComplete="tel"
            />
          </div>
        </div>

        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="reg-password">Password</label>
            <div className="input-with-icon">
              <Lock size={16} className="input-icon" />
              <input
                id="reg-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 chars"
                autoComplete="new-password"
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="reg-confirm-password">Confirm Password</label>
            <div className="input-with-icon">
              <Lock size={16} className="input-icon" />
              <input
                id="reg-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
                required
              />
            </div>
          </div>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
          />
          <span>
            I agree to the{" "}
            <Link className="text-link" to="/terms">
              Terms and Conditions
            </Link>
            .
          </span>
        </label>

        <button className="btn btn-full" type="submit" disabled={loading || !isSupabaseConfigured}>
          <UserPlus size={16} />
          {loading ? "Creating Account..." : "Create Account"}
        </button>
      </form>

      <div className="auth-links">
        <span>
          Already have an account?{" "}
          <Link className="text-link" to="/">
            Sign in
          </Link>
        </span>
      </div>
    </AuthLayout>
  );
}
