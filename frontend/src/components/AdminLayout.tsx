import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Hourglass,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserPlus,
  UserCog,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, role, signOut } = useAuth();
  const location = useLocation();
  const { showSuccess } = useToast();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await signOut();
    showSuccess("Signed out.");
  }

  function closeMobileNav() {
    setMobileOpen(false);
  }

  return (
    <div className="admin-layout">
      <aside className={`admin-sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "open" : ""}`}>
        <div className="sidebar-collapse-row">
          <div className="admin-sidebar-header" style={{ marginBottom: 0, borderBottom: "none", padding: "0 0.35rem" }}>
            <strong>Admin Console</strong>
            <span>{user?.email}</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <NavLink
          to="/admin"
          onClick={closeMobileNav}
          className={`sidebar-btn ${location.pathname === "/admin" && !location.search ? "active" : ""}`}
          title="Admin Dashboard"
        >
          <LayoutDashboard size={16} /> <span className="sidebar-label">Dashboard</span>
        </NavLink>
        {[
          ["all", "All Grievances", ListChecks],
          ["pending", "Pending Complaints", Hourglass],
          ["in_progress", "In Progress", Clock],
          ["resolved", "Resolved Complaints", CheckCircle2],
          ["rejected", "Rejected Complaints", XCircle],
          ["departments", "Department Management", Building2],
          ["citizens", "Citizen Management", Users],
          ["analytics", "Reports & Analytics", BarChart3],
          ["profile", "Admin Profile", UserCog],
        ].map(([section, label, Icon]) => (
          <NavLink
            key={section as string}
            to={`/admin?section=${section}`}
            onClick={closeMobileNav}
            className={({ isActive }) => `sidebar-btn ${isActive && new URLSearchParams(location.search).get("section") === section ? "active" : ""}`}
            title={label as string}
          >
            <Icon size={16} /> <span className="sidebar-label">{label as string}</span>
          </NavLink>
        ))}
        {role === "admin" && (
        <NavLink
          to="/admin/register"
          onClick={closeMobileNav}
          className={({ isActive }) => `sidebar-btn ${isActive ? "active" : ""}`}
          title="Register Admin"
        >
          <UserPlus size={16} /> <span className="sidebar-label">Register Admin</span>
        </NavLink>
        )}
        <button type="button" className="sidebar-btn" title="Logout" onClick={handleLogout}>
          <LogOut size={16} /> <span className="sidebar-label">Logout</span>
        </button>
      </aside>

      <div className="admin-main">
        <div className="admin-mobile-bar">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMobileOpen((open) => !open)}>
            {mobileOpen ? <X size={16} /> : <Menu size={16} />} Menu
          </button>
          <span className="badge">{location.pathname === "/admin/register" ? "Register Admin" : "Admin Dashboard"}</span>
        </div>
        {children}
      </div>
    </div>
  );
}
