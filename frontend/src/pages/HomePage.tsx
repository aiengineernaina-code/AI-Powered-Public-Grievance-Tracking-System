import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export function HomePage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { showSuccess } = useToast();

  async function handleLogout() {
    await signOut();
    showSuccess("Logged out successfully.");
    navigate("/", { replace: true });
  }

  return (
    <section className="wide-card" style={{ textAlign: "center" }}>
      <h1 className="card-title">Welcome! We will build it later.</h1>
      <p className="card-subtitle" style={{ marginBottom: "1.5rem" }}>
        Signed in as <strong>{user?.email}</strong>
      </p>
      <button type="button" className="btn btn-secondary" onClick={handleLogout}>
        Logout
      </button>
    </section>
  );
}
