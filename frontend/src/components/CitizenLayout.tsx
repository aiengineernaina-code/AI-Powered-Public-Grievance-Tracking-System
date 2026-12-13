import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Bell,
  FilePlus2,
  Home,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  SearchCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export function CitizenLayout({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const { showSuccess } = useToast();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await signOut();
    showSuccess("Logged out successfully.");
    navigate("/login", { replace: true });
  }

  return (
    <div className="admin-layout">
      <aside className={`admin-sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "open" : ""}`}>
        <div className="sidebar-collapse-row">
          <div className="admin-sidebar-header" style={{ marginBottom: 0, borderBottom: "none", padding: "0 0.35rem" }}>
            <strong>Citizen Portal</strong>
            <span>{user?.email}</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <NavLink
          to="/dashboard"
          className={({ isActive }) => `sidebar-btn ${isActive ? "active" : ""}`}
          style={{ textDecoration: "none" }}
          onClick={() => setMobileOpen(false)}
          title="Dashboard"
        >
          <Home size={16} />
          <span className="sidebar-label">Dashboard</span>
        </NavLink>
        <NavLink
          to="/submit"
          className={({ isActive }) => `sidebar-btn ${isActive ? "active" : ""}`}
          style={{ textDecoration: "none" }}
          onClick={() => setMobileOpen(false)}
          title="Submit Grievance"
        >
          <FilePlus2 size={16} />
          <span className="sidebar-label">Submit Grievance</span>
        </NavLink>
        <NavLink
          to="/grievances"
          className={({ isActive }) => `sidebar-btn ${isActive ? "active" : ""}`}
          style={{ textDecoration: "none" }}
          onClick={() => setMobileOpen(false)}
          title="My Grievances"
        >
          <ListChecks size={16} />
          <span className="sidebar-label">My Grievances</span>
        </NavLink>
        <NavLink
          to="/track"
          className={({ isActive }) => `sidebar-btn ${isActive ? "active" : ""}`}
          style={{ textDecoration: "none" }}
          onClick={() => setMobileOpen(false)}
          title="Track Complaint"
        >
          <SearchCheck size={16} />
          <span className="sidebar-label">Track Complaint</span>
        </NavLink>
        <NavLink
          to="/profile"
          className={({ isActive }) => `sidebar-btn ${isActive ? "active" : ""}`}
          style={{ textDecoration: "none" }}
          onClick={() => setMobileOpen(false)}
          title="Profile & Notifications"
        >
          <Bell size={16} />
          <span className="sidebar-label">Profile &amp; Alerts</span>
        </NavLink>

        <button type="button" className="sidebar-btn" onClick={handleLogout} title="Logout">
          <LogOut size={16} />
          <span className="sidebar-label">Logout</span>
        </button>
      </aside>

      <div className="admin-main">
        <div className="admin-mobile-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setMobileOpen((v) => !v)}
          >
            <Menu size={16} /> Menu
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
