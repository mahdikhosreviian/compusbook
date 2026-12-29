import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { notificationsApi } from "../api/endpoints";
import { useAuth } from "./AuthContext";

type NotificationsValue = {
  unread: number;
  refreshUnread: () => Promise<void>;
  setUnread: (value: number) => void;
  decrementUnread: (amount?: number) => void;
};

const NotificationsContext = createContext<NotificationsValue | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [unread, setUnread] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (!isAuthenticated) {
      setUnread(0);
      return;
    }
    try {
      const data = await notificationsApi.unreadCount();
      setUnread(data.unread_count);
    } catch {
      /* keep the last known count; a page-level error is enough */
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnread(0);
      return;
    }
    void refreshUnread();
    const timer = window.setInterval(() => void refreshUnread(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshUnread();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthenticated, refreshUnread]);

  const decrementUnread = useCallback((amount = 1) => {
    setUnread((current) => Math.max(0, current - amount));
  }, []);

  const value = useMemo<NotificationsValue>(
    () => ({ unread, refreshUnread, setUnread, decrementUnread }),
    [unread, refreshUnread, decrementUnread],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsValue {
  const value = useContext(NotificationsContext);
  if (!value)
    throw new Error("useNotifications must be used inside NotificationsProvider");
  return value;
}
