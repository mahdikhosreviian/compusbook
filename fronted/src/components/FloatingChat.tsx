import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext";
import { useAuth } from "../context/AuthContext";
import { IconClose, IconInfo, IconMessage, IconShield } from "./Icons";

type Position = { x: number; y: number };

const STORAGE_KEY = "campusbook.chat.position.v1";
const SIZE = 58;

function readPosition(): Position | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Position;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export default function FloatingChat() {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Position | null>(readPosition);
  const [dragging, setDragging] = useState(false);
  const drag = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: 0,
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const onResize = () => {
      setPos((current) => {
        if (!current) return current;
        return {
          x: Math.min(Math.max(10, current.x), window.innerWidth - SIZE - 10),
          y: Math.min(Math.max(10, current.y), window.innerHeight - SIZE - 10),
        };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const snap = (current: Position) => {
    const maxX = window.innerWidth - SIZE - 16;
    const x = current.x + SIZE / 2 < window.innerWidth / 2 ? 16 : Math.max(16, maxX);
    const y = Math.min(
      Math.max(84, current.y),
      window.innerHeight - SIZE - 90,
    );
    const next = { x, y };
    setPos(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const origin = pos ?? { x: rect.left, y: rect.top };
    drag.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: origin.x,
      originY: origin.y,
      moved: 0,
    };
    setPos(origin);
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!drag.current.active) return;
    const dx = event.clientX - drag.current.startX;
    const dy = event.clientY - drag.current.startY;
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    setPos({
      x: Math.min(Math.max(8, drag.current.originX + dx), window.innerWidth - SIZE - 8),
      y: Math.min(Math.max(72, drag.current.originY + dy), window.innerHeight - SIZE - 8),
    });
  };

  const endDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!drag.current.active) return;
    drag.current.active = false;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(drag.current.pointerId);
    } catch {
      /* ignore */
    }
    if (drag.current.moved < 7) {
      setOpen(true);
      return;
    }
    if (pos) snap(pos);
  };

  const style: CSSProperties = pos
    ? {
        left: pos.x,
        top: pos.y,
        right: "auto",
        bottom: "auto",
        transition: dragging ? "none" : "left 0.5s cubic-bezier(0.34, 1.56, 0.64, 1), top 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)",
      }
    : {};

  return (
    <>
      {open ? (
        <section className="chat-panel" aria-label={t("chat.title")}>
          <header className="chat-panel__head">
            <span className="chat-panel__head-icon" aria-hidden="true">
              <IconMessage size={19} />
            </span>
            <span className="chat-panel__head-copy">
              <strong>{t("chat.title")}</strong>
              <span>{t("chat.subtitle")}</span>
            </span>
            <button
              type="button"
              className="icon-button icon-button--plain"
              onClick={() => setOpen(false)}
              aria-label={t("chat.close")}
              style={{ color: "rgba(214,247,232,0.7)" }}
            >
              <IconClose size={19} />
            </button>
          </header>

          <div className="chat-panel__body">
            <div className="chat-panel__empty">
              <span className="chat-panel__empty-icon" aria-hidden="true">
                <IconInfo size={25} />
              </span>
              <h3>{t("chat.unavailableTitle")}</h3>
              <p>{t("chat.unavailableText")}</p>
              <p className="small" style={{ opacity: 0.7 }}>
                {t("chat.privateUnavailable")}
              </p>
            </div>
          </div>

          <footer className="chat-panel__foot">
            <span className="chat-panel__notice">
              <IconShield size={13} />
              {isAuthenticated ? t("chat.composerDisabled") : t("chat.guestHint")}
            </span>
            <div className="chat-panel__composer">
              <input
                type="text"
                placeholder={t("chat.composerDisabled")}
                aria-label={t("chat.composerDisabled")}
                disabled
              />
              <button type="button" disabled aria-label={t("chat.composerDisabled")}>
                <IconMessage size={17} />
              </button>
            </div>
            {!isAuthenticated ? (
              <Link to="/auth" className="small" style={{ color: "var(--emerald-300)" }}>
                {t("header.loginCta")}
              </Link>
            ) : null}
          </footer>
        </section>
      ) : null}

      <div className="chat-dock">
        <button
          type="button"
          className={`chat-fab${dragging ? " is-dragging" : ""}`}
          style={style}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          aria-label={open ? t("chat.close") : t("chat.open")}
          title={t("chat.dragHint")}
        >
          <IconMessage size={24} />
        </button>
      </div>
    </>
  );
}
