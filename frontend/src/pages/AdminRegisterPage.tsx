import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Building2, Mail, ShieldCheck, User, UserCog, UserPlus } from "lucide-react";
import { PasswordInput } from "../components/PasswordInput";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { listDepartments, registerAdminAccount } from "../lib/api";
import type { Department } from "../types/grievance";

export function AdminRegisterPage() {
  const { session } = useAuth();
  const { showError, showSuccess } = useToast();

  const [action, setAction] = useState<"create" | "repair">("create");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [accountRole, setAccountRole] = useState<"admin" | "department_staff">("admin");
  const [departmentId, setDepartmentId] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void listDepartments()
      .then(setDepartments)
      .catch(() => {});
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (action === "create" && trimmedName.length < 2) {
      showError("Please enter a valid full name (at least 2 characters).");
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError("Please enter a valid administrator email address.");
      return;
    }
    if (action === "create" && password.length < 8) {
      showError("Administrator password must be at least 8 characters long.");
      return;
    }
    if (action === "create" && password !== confirmPassword) {
      showError("Password and Confirm Password do not match.");
      return;
    }
    if (!session?.access_token) {
      showError("Your administrator session has expired. Please sign in again.");
      return;
    }

    setLoading(true);
    try {
      const res = await registerAdminAccount(session.access_token, {
        email: trimmedEmail,
        role: accountRole,
        department_id: accountRole === "department_staff" && departmentId ? departmentId : null,
        ...(action === "create" ? { full_name: trimmedName, password } : {}),
      });
      showSuccess(res.message || `Registered ${res.email} as ${res.role}.`);
      if (action === "create") {
        setFullName("");
        setEmail("");
        setPassword("");
        setConfirmPassword("");
        setDepartmentId("");
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to register administrator.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="admin-register-page">
      <header className="admin-register-header">
        <span className="badge"><ShieldCheck size={13} /> Admin-Only Provisioning</span>
        <h1 className="card-title">Admin account access</h1>
        <p className="card-subtitle" style={{ marginBottom: 0 }}>
          Create a new staff account or update the role on an existing account.
        </p>
      </header>

      <div className="wide-card admin-register-card">
        <div className="admin-register-toggle" role="tablist" aria-label="Admin account action">
          <button type="button" role="tab" aria-selected={action === "create"} className={action === "create" ? "active" : ""} onClick={() => setAction("create")}>
            <UserPlus size={16} /> Create account
          </button>
          <button type="button" role="tab" aria-selected={action === "repair"} className={action === "repair" ? "active" : ""} onClick={() => setAction("repair")}>
            <UserCog size={16} /> Update existing role
          </button>
        </div>

        <p className="card-subtitle admin-register-hint">
          {action === "create"
            ? "Create sign-in credentials for a system administrator or department staff member."
            : "Enter the account’s exact email and select its role. The account password stays unchanged."}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          {action === "create" && (
            <div className="form-group">
              <label htmlFor="admin-reg-name">Full name</label>
              <div className="input-with-icon">
                <User size={16} className="input-icon" />
                <input id="admin-reg-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter full name" autoComplete="name" required />
              </div>
            </div>
          )}

          <div className="form-group">
            <label htmlFor="admin-reg-email">Account email</label>
            <div className="input-with-icon">
              <Mail size={16} className="input-icon" />
              <input id="admin-reg-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organization.gov" autoComplete="off" required />
            </div>
          </div>

          <div className="form-grid admin-register-role-grid">
            <div className="form-group">
              <label htmlFor="admin-reg-role">Account role</label>
              <select id="admin-reg-role" value={accountRole} onChange={(e) => setAccountRole(e.target.value as "admin" | "department_staff")}>
                <option value="admin">System Administrator</option>
                <option value="department_staff">Department Staff</option>
              </select>
            </div>

            {accountRole === "department_staff" && (
              <div className="form-group">
                <label htmlFor="admin-reg-dept">Assigned department</label>
                <div className="input-with-icon">
                  <Building2 size={16} className="input-icon" />
                  <select id="admin-reg-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} style={{ paddingLeft: "2.35rem" }}>
                    <option value="">Select department (optional)</option>
                    {departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name} ({dept.code})</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>

          {action === "create" && (
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="admin-reg-password">Password</label>
                <PasswordInput id="admin-reg-password" value={password} onChange={setPassword} placeholder="At least 8 characters" autoComplete="new-password" required />
              </div>
              <div className="form-group">
                <label htmlFor="admin-reg-confirm">Confirm password</label>
                <PasswordInput id="admin-reg-confirm" value={confirmPassword} onChange={setConfirmPassword} placeholder="Re-enter password" autoComplete="new-password" required />
              </div>
            </div>
          )}

          <div className="form-actions admin-register-actions">
            <Link className="btn btn-secondary" to="/admin"><ArrowLeft size={15} /> Dashboard</Link>
            <button className="btn" type="submit" disabled={loading}>
              {action === "create" ? <UserPlus size={16} /> : <UserCog size={16} />}
              {loading ? "Saving..." : action === "create" ? "Create account" : "Update role"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
