import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AUTH_LOST_EVENT, tokenStore } from "../api/client";
import { authApi } from "../api/endpoints";
import type { AuthRegisterResponse, LoginResponse, User } from "../api/types";

type AuthValue = {
  user: User | null;
  ready: boolean;
  isAdmin: boolean;
  isVerified: boolean;
  signInWithPassword: (phone: string, password: string) => Promise<User>;
  signInWithOtp: (phone: string, code: string) => Promise<User>;
  register: (input: {
    phone: string;
    password: string;
    password_confirm: string;
    full_name: string;
    university?: number | null;
    student_number?: string;
  }) => Promise<AuthRegisterResponse>;
  registerComplete: (input: {
    phone: string;
    code: string;
    password: string;
    password_confirm: string;
    full_name: string;
    university?: number | null;
    student_number?: string;
  }) => Promise<User>;
  signOut: () => Promise<void>;
  reloadUser: () => Promise<void>;
  patchUser: (next: User) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

function applySession(payload: LoginResponse): User {
  tokenStore.set(payload.access, payload.refresh);
  return payload.user;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      if (!tokenStore.access) {
        setReady(true);
        return;
      }
      try {
        const me = await authApi.me();
        if (active) setUser(me);
      } catch {
        // A network failure must not silently destroy a valid token; a 401
        // already clears the store inside the API client.
        if (active) setUser(null);
      } finally {
        if (active) setReady(true);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onLost = () => setUser(null);
    window.addEventListener(AUTH_LOST_EVENT, onLost);
    return () => window.removeEventListener(AUTH_LOST_EVENT, onLost);
  }, []);

  const signInWithPassword = useCallback(async (phone: string, password: string) => {
    const result = await authApi.login(phone, password);
    const next = applySession(result);
    setUser(next);
    return next;
  }, []);

  const signInWithOtp = useCallback(async (phone: string, code: string) => {
    const result = await authApi.verifyOtp(phone, code);
    const next = applySession(result);
    setUser(next);
    return next;
  }, []);

  const register = useCallback(
    async (input: {
      phone: string;
      password: string;
      password_confirm: string;
      full_name: string;
      university?: number | null;
      student_number?: string;
    }) => authApi.register(input),
    [],
  );

  const registerComplete = useCallback(
    async (input: {
      phone: string;
      code: string;
      password: string;
      password_confirm: string;
      full_name: string;
      university?: number | null;
      student_number?: string;
    }) => {
      const result = await authApi.registerComplete(input);
      const next = applySession(result);
      setUser(next);
      return next;
    },
    [],
  );

  const signOut = useCallback(async () => {
    const refresh = tokenStore.refresh;
    try {
      if (refresh) await authApi.logout(refresh);
    } catch {
      // Local session still ends even if the blacklist request fails.
    } finally {
      tokenStore.clear();
      setUser(null);
    }
  }, []);

  const reloadUser = useCallback(async () => {
    const me = await authApi.me();
    setUser(me);
  }, []);

  const patchUser = useCallback((next: User) => setUser(next), []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      ready,
      isAdmin: Boolean(user?.is_staff),
      isVerified: user?.profile_status === "VERIFIED",
      signInWithPassword,
      signInWithOtp,
      register,
      registerComplete,
      signOut,
      reloadUser,
      patchUser,
    }),
    [user, ready, signInWithPassword, signInWithOtp, register, registerComplete, signOut, reloadUser, patchUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
