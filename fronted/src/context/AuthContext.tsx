import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { hasSession, logoutRequest, tokenStore } from "../api/client";
import { authApi } from "../api/endpoints";
import type {
  AuthRegisterResponse,
  LoginResponse,
  OtpChallenge,
  User,
} from "../api/types";

type AuthStatus = "loading" | "anonymous" | "authenticated";

type RegisterInput = {
  phone: string;
  password: string;
  password_confirm: string;
  full_name: string;
  university?: number | null;
  student_number?: string;
};

type AuthValue = {
  user: User | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isVerified: boolean;
  isStaff: boolean;
  loginWithPassword: (phone: string, password: string) => Promise<User>;
  requestOtp: (phone: string) => Promise<OtpChallenge>;
  verifyOtp: (phone: string, code: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<AuthRegisterResponse>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  setUser: (user: User | null) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

function applyLogin(data: LoginResponse): User {
  tokenStore.set(data.access, data.refresh);
  return data.user;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>(() =>
    hasSession() ? "loading" : "anonymous",
  );

  const setUser = useCallback((next: User | null) => {
    setUserState(next);
    setStatus(next ? "authenticated" : "anonymous");
  }, []);

  const refreshUser = useCallback(async () => {
    if (!hasSession()) {
      setUserState(null);
      setStatus("anonymous");
      return null;
    }
    try {
      const next = await authApi.me();
      setUser(next);
      return next;
    } catch {
      tokenStore.clear();
      setUser(null);
      return null;
    }
  }, [setUser]);

  useEffect(() => {
    if (!hasSession()) {
      setStatus("anonymous");
      return;
    }
    let active = true;
    authApi
      .me()
      .then((next) => {
        if (active) setUser(next);
      })
      .catch(() => {
        if (!active) return;
        tokenStore.clear();
        setUser(null);
      });
    return () => {
      active = false;
    };
  }, [setUser]);

  useEffect(() => {
    const onLost = () => setUser(null);
    window.addEventListener("campusbook:auth-lost", onLost);
    return () => window.removeEventListener("campusbook:auth-lost", onLost);
  }, [setUser]);

  const loginWithPassword = useCallback(
    async (phone: string, password: string) => {
      const data = await authApi.login(phone, password);
      const next = applyLogin(data);
      setUser(next);
      return next;
    },
    [setUser],
  );

  const requestOtp = useCallback(
    async (phone: string) => authApi.requestOtp(phone),
    [],
  );

  const verifyOtp = useCallback(
    async (phone: string, code: string) => {
      const data = await authApi.verifyOtp(phone, code);
      const next = applyLogin(data);
      setUser(next);
      return next;
    },
    [setUser],
  );

  const register = useCallback(
    async (input: RegisterInput) => authApi.register(input),
    [],
  );

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
      confirmPassword: string,
    ) => {
      const data = await authApi.changePassword(
        currentPassword,
        newPassword,
        confirmPassword,
      );
      tokenStore.set(data.access, data.refresh);
    },
    [],
  );

  const logout = useCallback(async () => {
    await logoutRequest();
    tokenStore.clear();
    setUser(null);
  }, [setUser]);

  const isVerified = user?.profile_status === "VERIFIED";
  const isStaff = Boolean(user?.is_staff);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated" && Boolean(user),
      isVerified,
      isStaff,
      loginWithPassword,
      requestOtp,
      verifyOtp,
      register,
      changePassword,
      logout,
      refreshUser,
      setUser,
    }),
    [
      user,
      status,
      isVerified,
      isStaff,
      loginWithPassword,
      requestOtp,
      verifyOtp,
      register,
      changePassword,
      logout,
      refreshUser,
      setUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
