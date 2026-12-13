import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { CitizenLayout } from "./components/CitizenLayout";
import { AdminLayout } from "./components/AdminLayout";
import { useAuth } from "./context/AuthContext";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AdminRegisterPage } from "./pages/AdminRegisterPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { GrievancesPage } from "./pages/GrievancesPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RegisterPage } from "./pages/RegisterPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { SubmitGrievancePage } from "./pages/SubmitGrievancePage";
import { TermsPage } from "./pages/TermsPage";
import { TrackComplaintPage } from "./pages/TrackComplaintPage";

const KEEP_ALIVE_INTERVAL_MS = 10 * 60 * 1000;
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";

function useBackendKeepAlive() {
  useEffect(() => {
    const healthUrl = `${API_BASE_URL.replace(/\/$/, "")}/health`;
    const ping = () => {
      void fetch(healthUrl, { method: "GET", cache: "no-store" }).catch(() => {
        // Keep-alive is best-effort; normal API requests report service errors to users.
      });
    };

    ping();
    const intervalId = window.setInterval(ping, KEEP_ALIVE_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, []);
}

function ProtectedCitizenRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <CitizenLayout>{children}</CitizenLayout>;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { user, role, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (!user) {
    return <Navigate to="/login?role=admin" replace />;
  }

  if (role !== "admin" && role !== "department_staff") {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function StrictAdminRoute({ children }: { children: ReactNode }) {
  const { user, role, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (!user) {
    return <Navigate to="/login?role=admin" replace />;
  }

  if (role === "department_staff") {
    return <Navigate to="/admin" replace />;
  }

  if (role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function HomeIndexRoute() {
  const { user, role, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (role === "admin" || role === "department_staff") {
    return <Navigate to="/admin" replace />;
  }

  return (
    <CitizenLayout>
      <HomePage />
    </CitizenLayout>
  );
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { user, role, loading } = useAuth();

  if (loading) {
    return <p>Loading...</p>;
  }

  if (user) {
    const isAdmin = role === "admin" || role === "department_staff";
    return <Navigate to={isAdmin ? "/admin" : "/dashboard"} replace />;
  }

  return <>{children}</>;
}

export function App() {
  useBackendKeepAlive();
  const { user, role } = useAuth();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isAdmin = role === "admin" || role === "department_staff";
  const isWorkspaceRoute =
    location.pathname === "/" ||
    location.pathname === "/admin" ||
    location.pathname === "/admin/register" ||
    location.pathname === "/dashboard" ||
    location.pathname === "/home" ||
    location.pathname === "/submit" ||
    location.pathname === "/grievances" ||
    location.pathname === "/track" ||
    location.pathname === "/profile";

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/" onClick={() => setMobileNavOpen(false)}>
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck size={18} />
          </span>
          <span>CivicPulse AI</span>
        </NavLink>

        {user && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label="Toggle navigation"
              onClick={() => setMobileNavOpen((prev) => !prev)}
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        )}

        {user && (
          <nav className={`nav-links ${mobileNavOpen ? "open" : ""}`}>
            {isAdmin ? (
              <>
                <NavLink to="/admin" onClick={() => setMobileNavOpen(false)}>
                  <LayoutDashboard size={15} /> Admin Dashboard
                </NavLink>
                <span className="nav-user-pill">{role.replace("_", " ")}</span>
              </>
            ) : (
              <>
                <NavLink to="/dashboard" onClick={() => setMobileNavOpen(false)}>
                  <LayoutDashboard size={15} /> Workspace
                </NavLink>
                <span className="nav-user-pill">{role.replace("_", " ")}</span>
              </>
            )}
          </nav>
        )}
      </header>

      <main className={isWorkspaceRoute ? "" : "container"} style={isWorkspaceRoute ? { flex: 1 } : undefined}>
        <Routes>
          <Route path="/" element={<HomeIndexRoute />} />
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="/admin/login" element={<Navigate to="/login?role=admin" replace />} />
          <Route
            path="/admin/register"
            element={
              <StrictAdminRoute>
                <AdminLayout>
                  <AdminRegisterPage />
                </AdminLayout>
              </StrictAdminRoute>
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
              <ProtectedCitizenRoute>
                <HomePage />
              </ProtectedCitizenRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedCitizenRoute>
                <HomePage />
              </ProtectedCitizenRoute>
            }
          />
          <Route
            path="/submit"
            element={
              <ProtectedCitizenRoute>
                <SubmitGrievancePage />
              </ProtectedCitizenRoute>
            }
          />
          <Route
            path="/grievances"
            element={
              <ProtectedCitizenRoute>
                <GrievancesPage />
              </ProtectedCitizenRoute>
            }
          />
          <Route
            path="/track"
            element={
              <ProtectedCitizenRoute>
                <TrackComplaintPage />
              </ProtectedCitizenRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedCitizenRoute>
                <ProfilePage />
              </ProtectedCitizenRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminDashboardPage />
              </AdminRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
