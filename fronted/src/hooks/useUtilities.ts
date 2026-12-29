import { useEffect, useRef, useState } from "react";

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}

export function useCountdown(
  target: string | null | undefined,
  enabled = true,
): { secondsLeft: number; expired: boolean; active: boolean } {
  const compute = () => {
    if (!target) return { secondsLeft: 0, expired: false, active: false };
    const diff = new Date(target).getTime() - Date.now();
    return {
      secondsLeft: Math.max(0, Math.floor(diff / 1000)),
      expired: diff <= 0,
      active: true,
    };
  };
  const [state, setState] = useState(compute);

  useEffect(() => {
    if (!enabled || !target) {
      setState({ secondsLeft: 0, expired: false, active: false });
      return;
    }
    const update = () => setState(compute());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, enabled]);

  return state;
}

export function usePageMeta(title: string, description?: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = title ? `${title} · CampusBook` : "CampusBook";
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    const previousDescription = meta?.content;
    if (description) {
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "description";
        document.head.appendChild(meta);
      }
      meta.content = description;
    }
    let ogTitle = document.querySelector<HTMLMetaElement>(
      'meta[property="og:title"]',
    );
    if (!ogTitle) {
      ogTitle = document.createElement("meta");
      ogTitle.setAttribute("property", "og:title");
      document.head.appendChild(ogTitle);
    }
    ogTitle.content = title || "CampusBook";
    return () => {
      document.title = previous;
      if (meta && previousDescription !== undefined) {
        meta.content = previousDescription;
      }
    };
  }, [title, description]);
}

export function usePersistentState<T>(
  key: string,
  initial: T | (() => T),
): [T, (value: T | ((current: T) => T)) => void] {
  const [state, setState] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {
      /* ignore */
    }
    return typeof initial === "function"
      ? (initial as () => T)()
      : initial;
  });

  const set = (value: T | ((current: T) => T)) => {
    setState((current) => {
      const next =
        typeof value === "function"
          ? (value as (current: T) => T)(current)
          : value;
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return [state, set];
}

export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
