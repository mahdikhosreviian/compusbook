import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Header from "../Header";
import MobileNav from "../MobileNav";
import Footer from "../Footer";
import FloatingChat from "../FloatingChat";

function useOnlineStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const online = useOnlineStatus();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    const main = document.getElementById("main-content");
    main?.focus({ preventScroll: true });
  }, [location.pathname]);

  useEffect(() => {
    if (!online) {
      const onReconnect = () => navigate(location.pathname, { replace: true });
      window.addEventListener("online", onReconnect, { once: true });
      return () => window.removeEventListener("online", onReconnect);
    }
    return undefined;
  }, [online, navigate, location.pathname]);

  return (
    <>
      {!online ? <div className="network-banner">اتصال اینترنت قطع است · You are offline</div> : null}
      <div className="app-shell">
        <Header />
        <main id="main-content" className="app-main" tabIndex={-1}>
          <Outlet />
        </main>
        <Footer />
        <MobileNav />
        <FloatingChat />
      </div>
    </>
  );
}
