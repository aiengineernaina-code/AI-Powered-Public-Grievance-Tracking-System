import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getCurrentUserProfile } from "../lib/api";
import { supabase } from "../lib/supabase";
import type { UserRole } from "../types/grievance";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  role: UserRole;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole>("citizen");
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    let authEventSeen = false;
    let roleSyncVersion = 0;

    async function syncProfileRole(nextSession: Session | null, version: number) {
      if (!nextSession?.access_token) {
        if (mounted && version === roleSyncVersion) setRole("citizen");
        return;
      }
      try {
        const me = await getCurrentUserProfile(nextSession.access_token);
        if (mounted && version === roleSyncVersion && me?.role) {
          setRole(me.role);
        }
      } catch {
        // Fail closed if the current session's role cannot be confirmed.
        if (mounted && version === roleSyncVersion) setRole("citizen");
      }
    }

    void supabase.auth.getSession().then(async ({ data }) => {
      // An auth event is newer than this initial lookup; don't let its result win a race.
      if (!mounted || authEventSeen) return;
      const version = ++roleSyncVersion;
      setSession(data.session);
      await syncProfileRole(data.session, version);
      if (mounted && version === roleSyncVersion) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      authEventSeen = true;
      const version = ++roleSyncVersion;
      setSession(nextSession);
      if (!nextSession?.access_token) {
        setRole("citizen");
        setLoading(false);
        return;
      }
      setLoading(true);
      void syncProfileRole(nextSession, version).finally(() => {
        if (mounted && version === roleSyncVersion) setLoading(false);
      });
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setRole("citizen");
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        role,
        loading,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
