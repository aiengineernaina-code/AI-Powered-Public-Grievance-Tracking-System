import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Hourglass,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Pencil,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Trash2,
  UserCog,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  correctGrievanceClassification,
  createDepartment,
  deleteDepartment,
  getAdminAnalytics,
  getAdminStats,
  getGrievanceById,
  listAdminCitizens,
  listAdminGrievances,
  listDepartments,
  updateDepartment,
  updateGrievanceStatus,
} from "../lib/api";
import type {
  AdminAnalytics,
  AdminGrievance,
  AdminStats,
  CitizenRecord,
  Department,
  GrievanceDetail,
  GrievancePriority,
  GrievanceStatus,
} from "../types/grievance";

type AdminSection =
  | "dashboard"
  | "all"
  | "pending"
  | "in_progress"
  | "resolved"
  | "rejected"
  | "departments"
  | "citizens"
  | "analytics"
  | "profile";

const CATEGORIES = [
  "Water Supply",
  "Electricity",
  "Public Works",
  "Transportation",
  "Sanitation",
  "Healthcare",
  "Education",
  "Public Safety",
  "Other",
];

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, session, role, signOut } = useAuth();
  const { showError, showSuccess } = useToast();

  const [section, setSection] = useState<AdminSection>(() => {
    const requested = new URLSearchParams(location.search).get("section") as AdminSection | null;
    return requested && ["all", "pending", "in_progress", "resolved", "rejected", "departments", "citizens", "analytics", "profile"].includes(requested)
      ? requested
      : "dashboard";
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [grievances, setGrievances] = useState<AdminGrievance[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [citizens, setCitizens] = useState<CitizenRecord[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  // Grievance filters & sort
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [prioFilter, setPrioFilter] = useState<GrievancePriority | "">("");
  const [statusFilter, setStatusFilter] = useState<GrievanceStatus | "">("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "priority">("newest");

  // Analytics date filters
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Grievance detail / management modal
  const [selectedGrievance, setSelectedGrievance] = useState<AdminGrievance | null>(null);
  const [detailData, setDetailData] = useState<GrievanceDetail | null>(null);
  const [editStatus, setEditStatus] = useState<GrievanceStatus>("under_review");
  const [editDeptId, setEditDeptId] = useState("");
  const [editPriority, setEditPriority] = useState<GrievancePriority>("medium");
  const [editCategory, setEditCategory] = useState("");
  const [editingAiResults, setEditingAiResults] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Department management form
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptDesc, setDeptDesc] = useState("");
  const [editingDept, setEditingDept] = useState<Department | null>(null);

  const token = session?.access_token ?? "";

  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("section") as AdminSection | null;
    setSection(requested && ["all", "pending", "in_progress", "resolved", "rejected", "departments", "citizens", "analytics", "profile"].includes(requested)
      ? requested
      : "dashboard");
  }, [location.search]);

  const loadCoreData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const grievanceSections: AdminSection[] = ["all", "pending", "in_progress", "resolved", "rejected"];

      if (section === "dashboard") {
        const [statsRes, deptsRes, grievRes] = await Promise.all([
          getAdminStats(token),
          listDepartments(),
          listAdminGrievances(token, { sort: sortBy }),
        ]);
        setStats(statsRes);
        setDepartments(deptsRes);
        setGrievances(grievRes);
      } else if (grievanceSections.includes(section)) {
        const effectiveStatus =
          section === "in_progress" || section === "resolved" || section === "rejected"
            ? section
            : statusFilter;
        const [deptsRes, grievRes] = await Promise.all([
          listDepartments(),
          listAdminGrievances(token, {
            search,
            department_id: deptFilter,
            category: catFilter,
            priority: prioFilter,
            status: effectiveStatus,
            sort: sortBy,
          }),
        ]);
        setDepartments(deptsRes);
        setGrievances(
          section === "pending"
            ? grievRes.filter((g) => g.status === "submitted" || g.status === "under_review")
            : grievRes
        );
      } else if (section === "departments") {
        setDepartments(await listDepartments());
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, [token, section, search, deptFilter, catFilter, prioFilter, statusFilter, sortBy, showError]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    if (!token) return;
    if (section === "citizens") {
      void listAdminCitizens(token)
        .then(setCitizens)
        .catch((err) => showError(err instanceof Error ? err.message : "Failed to load citizens."));
    }
    if (section === "analytics" || section === "dashboard") {
      void getAdminAnalytics(token, { start_date: startDate, end_date: endDate })
        .then(setAnalytics)
        .catch(() => {});
    }
  }, [token, section, startDate, endDate, showError]);

  async function openManageModal(item: AdminGrievance) {
    setSelectedGrievance(item);
    setEditStatus(item.status);
    setEditDeptId(item.department_id ?? "");
    setEditPriority(item.ai_priority ?? item.priority);
    setEditCategory(item.ai_category ?? item.category);
    setEditingAiResults(false);
    setStatusNote("");
    if (token) {
      try {
        const d = await getGrievanceById(token, item.id);
        setDetailData(d);
      } catch {
        setDetailData(null);
      }
    }
  }

  async function handleSaveGrievanceChanges(event: FormEvent) {
    event.preventDefault();
    if (!selectedGrievance || !token) return;

    setSavingUpdate(true);
    try {
      await updateGrievanceStatus(token, selectedGrievance.id, {
        status: editStatus,
        comment: statusNote.trim() || undefined,
      });

      const correction: {
        category?: string;
        priority?: GrievancePriority;
        department_id?: string | null;
        comment?: string;
      } = {};
      if (editCategory !== (selectedGrievance.ai_category ?? selectedGrievance.category)) {
        correction.category = editCategory;
      }
      if (editPriority !== (selectedGrievance.ai_priority ?? selectedGrievance.priority)) {
        correction.priority = editPriority;
      }
      if (editDeptId !== (selectedGrievance.department_id ?? "")) {
        correction.department_id = editDeptId || null;
      }
      if (Object.keys(correction).length > 0) {
        correction.comment = statusNote.trim() || "Administrator corrected AI triage results.";
        await correctGrievanceClassification(token, selectedGrievance.id, correction);
      }

      showSuccess(`Updated grievance ${selectedGrievance.tracking_code}.`);
      setSelectedGrievance(null);
      await loadCoreData();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to update grievance.");
    } finally {
      setSavingUpdate(false);
    }
  }

  async function handleCreateOrUpdateDept(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      if (editingDept) {
        await updateDepartment(token, editingDept.id, {
          name: deptName.trim(),
          description: deptDesc.trim(),
        });
        showSuccess("Department updated.");
      } else {
        await createDepartment(token, {
          code: deptCode.trim().toUpperCase(),
          name: deptName.trim(),
          description: deptDesc.trim(),
        });
        showSuccess("Department created.");
      }
      setDeptCode("");
      setDeptName("");
      setDeptDesc("");
      setEditingDept(null);
      const updated = await listDepartments();
      setDepartments(updated);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to save department.");
    }
  }

  async function handleDeleteDept(dept: Department) {
    if (!token) return;
    if (!window.confirm(`Delete department "${dept.name}"?`)) return;
    try {
      await deleteDepartment(token, dept.id);
      showSuccess("Department deleted.");
      setDepartments(await listDepartments());
    } catch (err) {
      showError(err instanceof Error ? err.message : "Could not delete department.");
    }
  }

  async function handleLogout() {
    await signOut();
    showSuccess("Signed out.");
    navigate("/admin/login", { replace: true });
  }

  function selectSection(next: AdminSection) {
    setSection(next);
    setSidebarOpen(false);
  }

  const isGrievanceView =
    section === "all" ||
    section === "pending" ||
    section === "in_progress" ||
    section === "resolved" ||
    section === "rejected";

  const maxDeptCount = Math.max(1, ...(analytics?.by_department.map((d) => d.count) ?? [1]));
  const maxCatCount = Math.max(1, ...(analytics?.by_category.map((c) => c.count) ?? [1]));
  const maxTrendCount = Math.max(1, ...(analytics?.monthly_trends.map((m) => m.submitted) ?? [1]));

  return (
    <div className="admin-layout">
      <aside className={`admin-sidebar ${collapsed ? "collapsed" : ""} ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-collapse-row">
          <div className="admin-sidebar-header" style={{ marginBottom: 0, borderBottom: "none", padding: "0 0.35rem" }}>
            <strong>Admin Console</strong>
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

        <button
          type="button"
          className={`sidebar-btn ${section === "dashboard" ? "active" : ""}`}
          title="Dashboard"
          aria-label="Dashboard"
          onClick={() => selectSection("dashboard")}
        >
          <LayoutDashboard size={16} /> <span className="sidebar-label">Dashboard</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "all" ? "active" : ""}`}
          title="All Grievances"
          aria-label="All Grievances"
          onClick={() => selectSection("all")}
        >
          <ListChecks size={16} /> <span className="sidebar-label">All Grievances</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "pending" ? "active" : ""}`}
          title="Pending Complaints"
          aria-label="Pending Complaints"
          onClick={() => selectSection("pending")}
        >
          <Hourglass size={16} /> <span className="sidebar-label">Pending Complaints</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "in_progress" ? "active" : ""}`}
          title="In Progress"
          aria-label="In Progress"
          onClick={() => selectSection("in_progress")}
        >
          <Clock size={16} /> <span className="sidebar-label">In Progress</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "resolved" ? "active" : ""}`}
          title="Resolved Complaints"
          aria-label="Resolved Complaints"
          onClick={() => selectSection("resolved")}
        >
          <CheckCircle2 size={16} /> <span className="sidebar-label">Resolved Complaints</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "rejected" ? "active" : ""}`}
          title="Rejected Complaints"
          aria-label="Rejected Complaints"
          onClick={() => selectSection("rejected")}
        >
          <XCircle size={16} /> <span className="sidebar-label">Rejected Complaints</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "departments" ? "active" : ""}`}
          title="Department Management"
          aria-label="Department Management"
          onClick={() => selectSection("departments")}
        >
          <Building2 size={16} /> <span className="sidebar-label">Department Management</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "citizens" ? "active" : ""}`}
          title="Citizen Management"
          aria-label="Citizen Management"
          onClick={() => selectSection("citizens")}
        >
          <Users size={16} /> <span className="sidebar-label">Citizen Management</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "analytics" ? "active" : ""}`}
          title="Reports & Analytics"
          aria-label="Reports & Analytics"
          onClick={() => selectSection("analytics")}
        >
          <BarChart3 size={16} /> <span className="sidebar-label">Reports &amp; Analytics</span>
        </button>
        <button
          type="button"
          className={`sidebar-btn ${section === "profile" ? "active" : ""}`}
          title="Admin Profile"
          aria-label="Admin Profile"
          onClick={() => selectSection("profile")}
        >
          <UserCog size={16} /> <span className="sidebar-label">Admin Profile</span>
        </button>
        {role === "admin" && (
          <button
            type="button"
            className="sidebar-btn"
            title="Register Admin"
            aria-label="Register Admin"
            onClick={() => {
              setSidebarOpen(false);
              navigate("/admin/register");
            }}
          >
            <UserPlus size={16} /> <span className="sidebar-label">Register Admin</span>
          </button>
        )}
        <button type="button" className="sidebar-btn" title="Logout" aria-label="Logout" onClick={handleLogout}>
          <LogOut size={16} /> <span className="sidebar-label">Logout</span>
        </button>
      </aside>

      <div className="admin-main">
        <div className="admin-mobile-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            <Menu size={16} /> Menu
          </button>
          <span className="badge">{section.replace("_", " ")}</span>
        </div>

        {section === "dashboard" && (
          <div>
            <div className="section-header">
              <div>
                <h1 className="card-title">Administrator Overview</h1>
                <p className="card-subtitle" style={{ marginBottom: 0 }}>
                  Live grievance metrics across all departments.
                </p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => selectSection("all")}>
                Manage All Grievances
              </button>
            </div>

            <div className="kpi-grid-6">
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Total Grievances</div>
                  <div className="kpi-value">{stats?.total ?? 0}</div>
                </div>
                <span className="kpi-icon"><FileText size={18} /></span>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Pending Grievances</div>
                  <div className="kpi-value">{stats?.pending ?? 0}</div>
                </div>
                <span className="kpi-icon"><Hourglass size={18} /></span>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">In Progress</div>
                  <div className="kpi-value">{stats?.in_progress ?? 0}</div>
                </div>
                <span className="kpi-icon"><Clock size={18} /></span>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Resolved Grievances</div>
                  <div className="kpi-value">{stats?.resolved ?? 0}</div>
                </div>
                <span className="kpi-icon"><CheckCircle2 size={18} /></span>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Rejected Grievances</div>
                  <div className="kpi-value">{stats?.rejected ?? 0}</div>
                </div>
                <span className="kpi-icon"><XCircle size={18} /></span>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">High / Critical Priority</div>
                  <div className="kpi-value">{stats?.high_priority ?? 0}</div>
                </div>
                <span className="kpi-icon"><AlertTriangle size={18} /></span>
              </div>
            </div>

            <div className="wide-card">
              <h2 style={{ marginTop: 0 }}>Recent Submissions</h2>
              {loading ? (
                <div className="skeleton-line" style={{ height: "90px" }} />
              ) : (
                <div className="table-wrap">
                  <table className="data-table admin-recent-table">
                    <thead>
                      <tr>
                        <th>Tracking ID</th>
                        <th>Title</th>
                        <th>Citizen</th>
                        <th>Department</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grievances.slice(0, 8).map((item) => (
                        <tr key={item.id}>
                          <td><code className="tracking-chip">{item.tracking_code}</code></td>
                          <td><strong>{item.title}</strong></td>
                          <td title={item.citizen_name || item.citizen_email}>{item.citizen_name || item.citizen_email}</td>
                          <td>{item.department_name ?? item.category}</td>
                          <td><span className={`badge priority-${item.priority}`}>{item.priority}</span></td>
                          <td><span className={`badge status-${item.status}`}>{item.status.replace("_", " ")}</span></td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void openManageModal(item)}
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {isGrievanceView && (
          <div className="wide-card">
            <div className="section-header">
              <div>
                <h1 className="card-title" style={{ textTransform: "capitalize" }}>
                  {section.replace("_", " ")} Grievances
                </h1>
                <p className="card-subtitle" style={{ marginBottom: 0 }}>
                  Search, filter, assign departments, and update complaint statuses.
                </p>
              </div>
            </div>

              <div className={`filter-bar admin-filter-bar ${section === "all" ? "has-status-filter" : ""}`}>
              <div className="filter-search-wrap">
                <Search size={16} className="input-icon" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tracking ID, title, citizen, or location..."
                />
              </div>
              <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={prioFilter}
                onChange={(e) => setPrioFilter(e.target.value as GrievancePriority | "")}
              >
                <option value="">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              {section === "all" && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as GrievanceStatus | "")}
                >
                  <option value="">All Statuses</option>
                  <option value="submitted">Submitted</option>
                  <option value="under_review">Under Review</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="rejected">Rejected</option>
                </select>
              )}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "newest" | "oldest" | "priority")}
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="priority">Highest Priority</option>
              </select>
            </div>

            {loading ? (
              <div className="skeleton-line" style={{ height: "120px" }} />
            ) : grievances.length === 0 ? (
              <div className="empty-state">No grievances match the selected filters.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table admin-grievance-table">
                  <thead>
                    <tr>
                      <th>Tracking ID</th>
                      <th>Title</th>
                      <th>Citizen</th>
                      <th>Category</th>
                      <th>Department</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grievances.map((item) => (
                      <tr key={item.id}>
                        <td><code className="tracking-chip">{item.tracking_code}</code></td>
                        <td><strong>{item.title}</strong></td>
                        <td title={item.citizen_name || item.citizen_email}>{item.citizen_name || item.citizen_email}</td>
                        <td>{item.category}</td>
                        <td>{item.department_name ?? "Unassigned"}</td>
                        <td><span className={`badge priority-${item.priority}`}>{item.priority}</span></td>
                        <td><span className={`badge status-${item.status}`}>{item.status.replace("_", " ")}</span></td>
                        <td>{new Date(item.created_at).toLocaleDateString()}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void openManageModal(item)}
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {section === "departments" && (
          <div className="wide-card">
            <h1 className="card-title">Department Management</h1>
            <p className="card-subtitle">Create, update, or remove public service departments.</p>

            <form className="form-section-card" onSubmit={handleCreateOrUpdateDept}>
              <h3 className="form-section-title">
                <Plus size={16} /> {editingDept ? `Edit ${editingDept.name}` : "Add New Department"}
              </h3>
              <div className="form-grid-3">
                {!editingDept && (
                  <div className="form-group">
                    <label htmlFor="dept-code">Code *</label>
                    <input
                      id="dept-code"
                      type="text"
                      value={deptCode}
                      onChange={(e) => setDeptCode(e.target.value)}
                      placeholder="e.g., PARKS"
                      required
                    />
                  </div>
                )}
                <div className="form-group">
                  <label htmlFor="dept-name">Department Name *</label>
                  <input
                    id="dept-name"
                    type="text"
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="e.g., Parks & Recreation"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="dept-desc">Description</label>
                  <input
                    id="dept-desc"
                    type="text"
                    value={deptDesc}
                    onChange={(e) => setDeptDesc(e.target.value)}
                    placeholder="Scope of civic responsibilities"
                  />
                </div>
              </div>
              <div className="form-actions" style={{ marginTop: "0.75rem", paddingTop: "0.75rem" }}>
                {editingDept && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setEditingDept(null);
                      setDeptName("");
                      setDeptDesc("");
                    }}
                  >
                    Cancel
                  </button>
                )}
                <button type="submit" className="btn btn-sm">
                  {editingDept ? "Save Department" : "Create Department"}
                </button>
              </div>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Description</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td><code className="tracking-chip">{d.code}</code></td>
                      <td><strong>{d.name}</strong></td>
                      <td>{d.description ?? "—"}</td>
                      <td>
                        <div style={{ display: "flex", gap: "0.4rem" }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditingDept(d);
                              setDeptName(d.name);
                              setDeptDesc(d.description ?? "");
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => void handleDeleteDept(d)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === "citizens" && (
          <div className="wide-card">
            <h1 className="card-title">Citizen Management</h1>
            <p className="card-subtitle">Registered citizen accounts and complaint counts.</p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Complaints Filed</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {citizens.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.full_name || "Citizen"}</strong></td>
                      <td>{c.email ?? "—"}</td>
                      <td>{c.phone ?? "—"}</td>
                      <td><span className="badge">{c.grievance_count}</span></td>
                      <td>{new Date(c.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === "analytics" && (
          <div>
            <div className="section-header">
              <div>
                <h1 className="card-title">Reports &amp; Analytics</h1>
                <p className="card-subtitle" style={{ marginBottom: 0 }}>
                  Live database analytics ({analytics?.total_records ?? 0} grievances in range).
                </p>
              </div>
              <div className="filter-bar" style={{ marginBottom: 0 }}>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="Start date"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="End date"
                />
              </div>
            </div>

            <div className="charts-grid">
              <div className="chart-card">
                <h3>Grievances by Department</h3>
                {(analytics?.by_department ?? []).map((item) => (
                  <div className="bar-row" key={item.name}>
                    <span>{item.name}</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${Math.round((item.count / maxDeptCount) * 100)}%` }}
                      />
                    </div>
                    <strong>{item.count}</strong>
                  </div>
                ))}
              </div>

              <div className="chart-card">
                <h3>Grievances by Category</h3>
                {(analytics?.by_category ?? []).map((item) => (
                  <div className="bar-row" key={item.name}>
                    <span>{item.name}</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${Math.round((item.count / maxCatCount) * 100)}%` }}
                      />
                    </div>
                    <strong>{item.count}</strong>
                  </div>
                ))}
              </div>

              <div className="chart-card">
                <h3>Monthly Complaint Trends</h3>
                {(analytics?.monthly_trends ?? []).map((m) => (
                  <div className="bar-row" key={m.month}>
                    <span>{m.month}</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${Math.round((m.submitted / maxTrendCount) * 100)}%` }}
                      />
                    </div>
                    <strong>{m.submitted}</strong>
                  </div>
                ))}
              </div>

              <div className="chart-card">
                <h3>Priority &amp; Status Distribution</h3>
                {(analytics?.priority_distribution ?? []).map((p) => (
                  <div className="bar-row" key={p.priority}>
                    <span style={{ textTransform: "capitalize" }}>{p.priority}</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${
                            analytics && analytics.total_records > 0
                              ? Math.round((p.count / analytics.total_records) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <strong>{p.count}</strong>
                  </div>
                ))}
                <div className="badge-row" style={{ marginTop: "0.9rem" }}>
                  <span className="badge status-resolved">
                    Resolved: {analytics?.status_summary.resolved ?? 0}
                  </span>
                  <span className="badge status-submitted">
                    Pending: {analytics?.status_summary.pending ?? 0}
                  </span>
                  <span className="badge status-in_progress">
                    In Progress: {analytics?.status_summary.in_progress ?? 0}
                  </span>
                  <span className="badge status-rejected">
                    Rejected: {analytics?.status_summary.rejected ?? 0}
                  </span>
                </div>
              </div>
            </div>

            <div className="wide-card">
              <h3 style={{ marginTop: 0 }}>Department-wise Resolution Performance</h3>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Total</th>
                      <th>Resolved</th>
                      <th>Pending</th>
                      <th>Resolution Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics?.department_performance ?? []).map((row) => (
                      <tr key={row.department}>
                        <td><strong>{row.department}</strong></td>
                        <td>{row.total}</td>
                        <td>{row.resolved}</td>
                        <td>{row.pending}</td>
                        <td><span className="badge">{row.resolution_rate}%</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {section === "profile" && (
          <div className="wide-card" style={{ maxWidth: "600px" }}>
            <h1 className="card-title">Administrator Profile</h1>
            <p className="card-subtitle">Active session and role-based access details.</p>
            <div className="form-section-card">
              <p><strong>Email:</strong> {user?.email}</p>
              <p><strong>Role:</strong> <span className="badge">{role}</span></p>
              <p style={{ marginBottom: 0 }}><strong>User ID:</strong> <code>{user?.id}</code></p>
            </div>
          </div>
        )}
      </div>

      {selectedGrievance && (
        <div className="modal-backdrop" onClick={() => setSelectedGrievance(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="section-header">
              <div>
                <code className="tracking-chip">{selectedGrievance.tracking_code}</code>
                <h2 style={{ margin: "0.4rem 0 0" }}>{selectedGrievance.title}</h2>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedGrievance(null)}
              >
                Close
              </button>
            </div>

            <p>{selectedGrievance.description}</p>
            <div className="grievance-meta" style={{ marginBottom: "1rem" }}>
              <span>Citizen: {selectedGrievance.citizen_name} ({selectedGrievance.citizen_email})</span>
              {selectedGrievance.location && <span>Location: {selectedGrievance.location}</span>}
            </div>

            {(selectedGrievance.ai_summary ||
              selectedGrievance.ai_category ||
              selectedGrievance.ai_suggested_department ||
              selectedGrievance.ai_priority) && (
              <div className="ai-preview-card" style={{ marginBottom: "1rem" }}>
                <strong style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                  <BrainCircuit size={15} /> AI Triage Report
                </strong>
                {selectedGrievance.ai_summary && (
                  <p className="admin-ai-summary">
                    <strong>Summary:</strong> {selectedGrievance.ai_summary}
                  </p>
                )}
                <div className="grievance-meta admin-ai-meta">
                  {selectedGrievance.ai_category && <span>Category: {selectedGrievance.ai_category}</span>}
                  <span>
                    AI Department: {selectedGrievance.ai_suggested_department ?? selectedGrievance.department_name ?? "Unassigned"}
                  </span>
                  <span>
                    AI Priority: {selectedGrievance.ai_priority ?? selectedGrievance.priority}
                  </span>
                  {typeof selectedGrievance.ai_confidence === "number" && (
                    <span>AI Confidence: {Math.round(selectedGrievance.ai_confidence * 100)}%</span>
                  )}
                </div>
                <div className="admin-ai-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      if (editingAiResults && selectedGrievance) {
                        setEditCategory(selectedGrievance.ai_category ?? selectedGrievance.category);
                        setEditPriority(selectedGrievance.ai_priority ?? selectedGrievance.priority);
                      }
                      setEditingAiResults((editing) => !editing);
                    }}
                  >
                    <Pencil size={14} /> {editingAiResults ? "Cancel AI Edit" : "Edit AI Results"}
                  </button>
                </div>
              </div>
            )}

            {selectedGrievance.attachment_url && (
              <p>
                <a
                  className="text-link"
                  href={selectedGrievance.attachment_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  View Uploaded Attachment
                </a>
              </p>
            )}

            <form onSubmit={handleSaveGrievanceChanges} className="form-section-card admin-update-form">
              <h3 className="form-section-title">Update Grievance</h3>
              <div className="form-grid admin-update-grid">
                <div className="form-group">
                  <label htmlFor="m-status">Status</label>
                  <select
                    id="m-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as GrievanceStatus)}
                  >
                    <option value="submitted">Submitted</option>
                    <option value="under_review">Under Review</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="m-dept">Department</label>
                  <select id="m-dept" value={editDeptId} onChange={(e) => setEditDeptId(e.target.value)}>
                    <option value="">Unassigned</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                {editingAiResults && <>
                  <div className="form-group">
                    <label htmlFor="m-cat">AI Category</label>
                    <select id="m-cat" value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="m-prio">AI Priority</label>
                    <select id="m-prio" value={editPriority} onChange={(e) => setEditPriority(e.target.value as GrievancePriority)}>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </>}
              </div>
              {editingAiResults && (
                <p className="admin-edit-hint">Correct the AI category or priority above. The department can be changed in the Department field.</p>
              )}
              <div className="form-group admin-remark-group">
                <label htmlFor="m-note">Official Remark / Resolution Note</label>
                <textarea
                  id="m-note"
                  rows={2}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Enter official remark for the citizen timeline..."
                />
              </div>
              <div className="form-actions admin-update-actions">
                <button type="submit" className="btn btn-sm" disabled={savingUpdate}>
                  {savingUpdate ? "Saving..." : "Save Update"}
                </button>
              </div>
            </form>

            {detailData && detailData.updates.length > 0 && (
              <div>
                <h3>Update History</h3>
                <ul className="timeline-list">
                  {detailData.updates.map((u) => (
                    <li key={u.id}>
                      <strong>{u.status.replace("_", " ")}</strong> — {u.comment} (
                      {new Date(u.created_at).toLocaleString()})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
