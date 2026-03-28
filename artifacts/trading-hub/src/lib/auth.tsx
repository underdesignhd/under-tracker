import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

interface AuthState {
  loading: boolean;
  authenticated: boolean;
  username: string | null;
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then((r) => r.json())
      .then((d: { authenticated: boolean; username?: string }) => {
        setAuthenticated(d.authenticated);
        setUsername(d.username ?? null);
      })
      .catch(() => setAuthenticated(false))
      .finally(() => setLoading(false));
  }, []);

  // Listen for 401 events from any API call and force logout to login screen
  useEffect(() => {
    function handleUnauthorized() {
      setAuthenticated(false);
      setUsername(null);
    }
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, []);

  async function login(user: string, pass: string): Promise<string | null> {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username: user, password: pass }),
    });
    const data = await res.json() as { ok?: boolean; error?: string; username?: string };
    if (res.ok && data.ok) {
      setAuthenticated(true);
      setUsername(data.username ?? user);
      return null;
    }
    return data.error ?? "Error al iniciar sesión";
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setAuthenticated(false);
    setUsername(null);
  }

  return (
    <AuthContext.Provider value={{ loading, authenticated, username, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
