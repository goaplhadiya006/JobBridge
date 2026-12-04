import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getToken, setToken } from "@/services/api";
import * as auth from "@/services/authService";
import type { RegistrationRequest, RegistrationResponse } from "@/services/authService";
import type { User } from "@/types";

interface AuthValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<User>;
  register: (d: RegistrationRequest) => Promise<RegistrationResponse>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  replaceToken: (t: string | null, remember?: boolean) => void;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  useEffect(() => {
    if (!getToken()) return;
    auth.meRequest().then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string, remember = true) => {
    const { token, user } = await auth.loginRequest({ email, password });
    setToken(token, remember); setUser(user); return user;
  }, []);
  const register = useCallback(async (d: Parameters<AuthValue["register"]>[0]) => {
    return auth.registerRequest(d);
  }, []);
  const logout = useCallback(async () => {
    // Clear this browser's credentials even if the API is unreachable; logout must not depend on activity logging.
    try { await auth.logoutRequest(); }
    catch { /* The server logout endpoint only records activity; local token removal is sufficient for this browser. */ }
    finally { setToken(null); setUser(null); }
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ user, loading, login, register, logout, setUser, replaceToken: setToken }),
    [user, loading, login, register, logout]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}
