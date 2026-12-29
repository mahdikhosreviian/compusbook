import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Palette = "arctic" | "emerald";
export type ThemeMode = "dark" | "light";

const PALETTE_KEY = "campusbook.v2.palette";
const MODE_KEY = "campusbook.v2.mode";

function readPalette(): Palette {
  try {
    const stored = window.localStorage.getItem(PALETTE_KEY);
    if (stored === "arctic" || stored === "emerald") return stored;
  } catch {
    /* ignore */
  }
  return "arctic";
}

function readMode(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(MODE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    /* ignore */
  }
  return "dark";
}

const META_COLOR: Record<ThemeMode, Record<Palette, string>> = {
  dark: { arctic: "#071722", emerald: "#04110d" },
  light: { arctic: "#edf7fb", emerald: "#edf8f2" },
};

type ThemeValue = {
  palette: Palette;
  setPalette: (palette: Palette) => void;
  togglePalette: () => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
};

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [palette, setPaletteState] = useState<Palette>(readPalette);
  const [mode, setModeState] = useState<ThemeMode>(readMode);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    document.documentElement.dataset.mode = mode;
    document.documentElement.style.colorScheme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", META_COLOR[mode][palette]);
    }
    try {
      window.localStorage.setItem(PALETTE_KEY, palette);
    } catch {
      /* ignore */
    }
    try {
      window.localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [palette, mode]);

  const setPalette = useCallback((next: Palette) => setPaletteState(next), []);
  const togglePalette = useCallback(
    () => setPaletteState((current) => (current === "arctic" ? "emerald" : "arctic")),
    [],
  );
  const setMode = useCallback((next: ThemeMode) => setModeState(next), []);
  const toggleMode = useCallback(
    () => setModeState((current) => (current === "dark" ? "light" : "dark")),
    [],
  );

  const value = useMemo(
    () => ({ palette, setPalette, togglePalette, mode, setMode, toggleMode }),
    [palette, setPalette, togglePalette, mode, setMode, toggleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
