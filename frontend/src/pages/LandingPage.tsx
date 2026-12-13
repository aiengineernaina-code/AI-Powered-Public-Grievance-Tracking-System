import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BrainCircuit,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getPublicPortalStats, listDepartments } from "../lib/api";
import type { Department, PublicPortalStats } from "../types/grievance";

export function LandingPage() {
  const { user, role } = useAuth();
  const [stats, setStats] = useState<PublicPortalStats>({
    total_grievances: 0,
    resolved_grievances: 0,
    departments_count: 0,
  });
  const [departments, setDepartments] = useState<Department[]>([]);

  useEffect(() => {
    void getPublicPortalStats()
      .then(setStats)
      .catch(() => {});
    void listDepartments()
      .then(setDepartments)
      .catch(() => {});
  }, []);

  const isAdmin = role === "admin" || role === "department_staff";

  return (
    <div className="landing-wrapper" id="home">
      <section className="landing-hero">
        <div>
          <span className="hero-badge">
            <Sparkles size={14} /> Official AI-Assisted Civic Resolution Portal
          </span>
          <h1>Your Voice Matters. We Make Every Grievance Count.</h1>
          <p>
            An intelligent public grievance management platform that helps citizens report issues,
            track complaints and receive transparent resolution updates.
          </p>
          <div className="hero-cta-row">
            {user ? (
              <Link className="btn" to={isAdmin ? "/admin" : "/dashboard"}>
                {isAdmin ? "Open Admin Dashboard" : "Open Citizen Dashboard"}
                <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link className="btn" to="/login">
                  Submit a Grievance
                  <ArrowRight size={16} />
                </Link>
                <Link className="btn btn-secondary" to="/register">
                  Create Citizen Account
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="hero-visual" aria-label="Digital Governance Illustration">
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "1.25rem" }}>
            <ShieldCheck size={24} color="#67e8f9" />
            <strong style={{ fontSize: "1.05rem" }}>CivicPulse AI Triage Engine</strong>
          </div>
          <svg
            viewBox="0 0 360 190"
            width="100%"
            height="auto"
            role="img"
            aria-label="Civic governance workflow graphic"
          >
            <rect x="10" y="12" width="340" height="48" rx="10" fill="rgba(255,255,255,0.12)" />
            <circle cx="36" cy="36" r="12" fill="#06B6D4" />
            <rect x="58" y="26" width="160" height="8" rx="4" fill="#FFFFFF" />
            <rect x="58" y="40" width="110" height="6" rx="3" fill="#BAE6FD" />
            <rect x="252" y="24" width="84" height="24" rx="12" fill="#2563EB" />

            <rect x="10" y="74" width="162" height="104" rx="10" fill="rgba(255,255,255,0.10)" />
            <rect x="24" y="92" width="90" height="8" rx="4" fill="#67E8F9" />
            <rect x="24" y="112" width="132" height="10" rx="5" fill="#FFFFFF" />
            <rect x="24" y="132" width="108" height="8" rx="4" fill="#CBD5E1" />
            <rect x="24" y="150" width="76" height="14" rx="7" fill="#16A34A" />

            <rect x="188" y="74" width="162" height="104" rx="10" fill="rgba(255,255,255,0.10)" />
            <rect x="204" y="134" width="20" height="28" rx="4" fill="#38BDF8" />
            <rect x="234" y="116" width="20" height="46" rx="4" fill="#60A5FA" />
            <rect x="264" y="100" width="20" height="62" rx="4" fill="#06B6D4" />
            <rect x="294" y="88" width="20" height="74" rx="4" fill="#22C55E" />
          </svg>
        </div>
      </section>

      <section className="stats-band">
        <div className="stats-band-inner">
          <div>
            <div className="stat-number">{stats.total_grievances}</div>
            <div className="stat-caption">Total Grievances Registered</div>
          </div>
          <div>
            <div className="stat-number">{stats.resolved_grievances}</div>
            <div className="stat-caption">Complaints Resolved</div>
          </div>
          <div>
            <div className="stat-number">{stats.departments_count || departments.length}</div>
            <div className="stat-caption">Connected Public Departments</div>
          </div>
        </div>
      </section>

      <section className="landing-section" id="how-it-works">
        <div className="section-heading">
          <h2>How It Works</h2>
          <p>A transparent four-step workflow from complaint filing to verified resolution.</p>
        </div>
        <div className="cards-grid-4">
          <article className="feature-card">
            <span className="feature-icon-box">
              <FileText size={20} />
            </span>
            <h3>1. Submit Complaint</h3>
            <p>Citizens file a complaint with location details and optional supporting evidence.</p>
          </article>
          <article className="feature-card">
            <span className="feature-icon-box">
              <BrainCircuit size={20} />
            </span>
            <h3>2. AI Classification</h3>
            <p>Our NLP engine detects category, priority, department routing, and summary.</p>
          </article>
          <article className="feature-card">
            <span className="feature-icon-box">
              <Clock size={20} />
            </span>
            <h3>3. Department Action</h3>
            <p>Authorized administrators review, assign departments, and post official remarks.</p>
          </article>
          <article className="feature-card">
            <span className="feature-icon-box">
              <CheckCircle2 size={20} />
            </span>
            <h3>4. Transparent Resolution</h3>
            <p>Track status updates in real time using your unique GRV tracking ID.</p>
          </article>
        </div>
      </section>

      <section className="landing-section" id="departments">
        <div className="section-heading">
          <h2>Public Departments</h2>
          <p>Complaints are automatically routed to the responsible municipal or state body.</p>
        </div>
        <div className="cards-grid-3">
          {departments.slice(0, 9).map((dept) => (
            <article key={dept.id} className="feature-card">
              <span className="feature-icon-box">
                <Building2 size={20} />
              </span>
              <h3>{dept.name}</h3>
              <p>{dept.description ?? "Public grievance resolution and citizen service unit."}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section" id="about">
        <div className="section-heading">
          <h2>Platform Capabilities</h2>
          <p>Built for accountability, speed, and security across citizens and administrators.</p>
        </div>
        <div className="cards-grid-3">
          <article className="feature-card">
            <span className="feature-icon-box">
              <BrainCircuit size={20} />
            </span>
            <h3>Dual-Tier AI &amp; ML Triage</h3>
            <p>
              Combines LLM classification with a calibrated TF-IDF + Logistic Regression fallback
              for uninterrupted service.
            </p>
          </article>
          <article className="feature-card">
            <span className="feature-icon-box">
              <UploadCloud size={20} />
            </span>
            <h3>Secure Evidence Storage</h3>
            <p>
              Supports validated photo and PDF attachments stored securely in Supabase Storage.
            </p>
          </article>
          <article className="feature-card">
            <span className="feature-icon-box">
              <Lock size={20} />
            </span>
            <h3>Role-Based Access Control</h3>
            <p>
              Strict separation between citizen accounts and administrative operations via JWT and
              PostgreSQL RLS.
            </p>
          </article>
        </div>
      </section>

      <section className="landing-section" id="contact">
        <div className="wide-card" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "1.5rem" }}>
          <div>
            <h2 style={{ margin: "0 0 0.4rem" }}>Citizen Helpdesk &amp; Contact</h2>
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              Need assistance with a filed grievance or portal access? Reach out to our support desk.
            </p>
          </div>
          <div className="grievance-meta" style={{ alignItems: "center", fontSize: "0.92rem" }}>
            <span>
              <Mail size={16} /> support@civicpulse.gov
            </span>
            <span>
              <Phone size={16} /> 1800-110-4200
            </span>
            <span>
              <MapPin size={16} /> Civic Governance Center
            </span>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="footer-grid">
          <div>
            <h4>CivicPulse AI</h4>
            <p style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.6 }}>
              AI-Powered Smart Public Grievance &amp; Resolution Tracking System for transparent,
              accountable civic governance.
            </p>
          </div>
          <div>
            <h4>Portal</h4>
            <div className="footer-links">
              <a href="#home">Home</a>
              <a href="#how-it-works">How It Works</a>
              <a href="#departments">Departments</a>
              <a href="#about">About</a>
            </div>
          </div>
          <div>
            <h4>Access</h4>
            <div className="footer-links">
              <Link to="/login">Citizen Login</Link>
              <Link to="/register">Citizen Registration</Link>
              <Link to="/admin/login">Admin Portal</Link>
              <Link to="/terms">Terms &amp; Conditions</Link>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} CivicPulse AI Public Grievance Platform.</span>
          <span>Built with React, FastAPI &amp; Supabase</span>
        </div>
      </footer>
    </div>
  );
}
