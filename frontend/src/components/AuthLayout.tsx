import type { ReactNode } from "react";
import { BrainCircuit, ShieldCheck, Sparkles, Clock } from "lucide-react";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-split">
      <aside className="auth-showcase">
        <div>
          <span className="showcase-pill">
            <Sparkles size={14} /> AI-Powered Civic Resolution
          </span>
          <h2>Smart Public Grievance &amp; Resolution Tracking</h2>
          <p>
            Submit civic issues in seconds, let AI route them to the right government department,
            and track every resolution milestone transparently.
          </p>
        </div>

        <div className="showcase-features">
          <div className="showcase-feature">
            <BrainCircuit size={18} className="showcase-feature-icon" />
            <div>
              <strong>Automated AI Classification</strong>
              <span>Instant department routing, priority detection, and complaint summary.</span>
            </div>
          </div>
          <div className="showcase-feature">
            <Clock size={18} className="showcase-feature-icon" />
            <div>
              <strong>Real-Time Status Tracking</strong>
              <span>Every complaint receives a unique tracking ID and audit timeline.</span>
            </div>
          </div>
          <div className="showcase-feature">
            <ShieldCheck size={18} className="showcase-feature-icon" />
            <div>
              <strong>Secure Citizen Portal</strong>
              <span>Protected authentication and role-based access powered by Supabase.</span>
            </div>
          </div>
        </div>
      </aside>

      <section className="auth-panel">{children}</section>
    </div>
  );
}
