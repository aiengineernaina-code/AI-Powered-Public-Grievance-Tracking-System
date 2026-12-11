import type { ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { FilePlus2, Home, ListChecks, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "./context/AuthContext";
import { useToast } from "./context/ToastContext";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { GrievancesPage } from "./pages/GrievancesPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { SubmitGrievancePage } from "./pages/SubmitGrievancePage";
import { TermsPage } from "./pages/TermsPage";

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (user) {
    return <Navigate to="/home" replace />;
  }

  return <>{children}</>;
}

export function App() {
  const { user, role, signOut } = useAuth();
  const { showSuccess } = useToast();
  const navigate = useNavigate();

  async function handleLogout() {
    await signOut();
    showSuccess("Logged out successfully.");
    navigate("/", { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to={user ? "/home" : "/"}>
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck size={18} />
          </span>
          <span>CivicPulse AI</span>
        </NavLink>

        {user && (
          <nav className="nav-links">
            <NavLink to="/home">
              <Home size={15} />
              Home
            </NavLink>
            <NavLink to="/submit">
              <FilePlus2 size={15} />
              Submit Grievance
            </NavLink>
            <NavLink to="/grievances">
              <ListChecks size={15} />
              My Grievances
            </NavLink>
            <span className="nav-user-pill">{role.replace("_", " ")}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
              <LogOut size={14} />
              Logout
            </button>
          </nav>
        )}
      </header>

      <main className="container">
        <Routes>
          <Route
            path="/"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <RegisterPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <PublicOnlyRoute>
                <ForgotPasswordPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/home"
            element={
              <ProtectedRoute>
                <HomePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/submit"
            element={
              <ProtectedRoute>
                <SubmitGrievancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grievances"
            element={
              <ProtectedRoute>
                <GrievancesPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
