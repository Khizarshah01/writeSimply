import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { isCoat, type CoatId } from "../components/cat/rig";
import type { FocusOn, ThemeId, WidthId } from "../lib/appearance";

export interface Preferences {
  theme: ThemeId;
  /** What new notes start with. Each note remembers its own. */
  font: string;
  fontSize: number;
  width: WidthId;
  autoSave: boolean;
  /** What stays lit in focus mode. */
  focusOn: FocusOn;
  /** Focus mode takes the whole screen. */
  focusFills: boolean;
  typewriter: boolean;
  /** Hide the bars while typing. */
  quiet: boolean;
  /** Remember how notes are written, to play it back. */
  replays: boolean;
  /** Words a day. */
  goal: number;
  /** A cat that follows the pointer. */
  cat: boolean;
  coat: CoatId;
  meows: boolean;
  /** The cat knocks a letter off the page when you stop writing. */
  pranks: boolean;
}

const DEFAULTS: Preferences = {
  theme: "light",
  font: "serif",
  fontSize: 20,
  width: "medium",
  autoSave: true,
  focusOn: "paragraph",
  focusFills: true,
  typewriter: false,
  quiet: true,
  replays: false,
  goal: 500,
  cat: false,
  coat: "black",
  meows: true,
  pranks: true,
};

/** One `localStorage` key per preference, as the first release had it. */
function stored(): Preferences {
  const preferences: Record<string, unknown> = { ...DEFAULTS };
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = localStorage.getItem(key);
    if (value === null) continue;
    if (typeof fallback === "boolean") preferences[key] = value === "true";
    else if (typeof fallback === "number") preferences[key] = Number(value) || fallback;
    else preferences[key] = value;
  }
  if (!isCoat(String(preferences.coat))) preferences.coat = DEFAULTS.coat;
  return preferences as unknown as Preferences;
}

export function usePreferences() {
  const [preferences, setPreferences] = useState(stored);
  const set = useCallback((change: Partial<Preferences>) => {
    setPreferences((previous) => ({ ...previous, ...change }));
    for (const [key, value] of Object.entries(change)) localStorage.setItem(key, String(value));
  }, []);
  return [preferences, set] as const;
}

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const watchSystem = (listener: () => void) => {
  systemDark.addEventListener("change", listener);
  return () => systemDark.removeEventListener("change", listener);
};

/** Applies the theme to the page and returns the one in effect. */
export function useTheme(theme: ThemeId): string {
  const isDark = useSyncExternalStore(watchSystem, () => systemDark.matches);
  const effective = theme === "auto" ? (isDark ? "dark" : "light") : theme;
  useEffect(() => {
    document.documentElement.dataset.theme = effective;
  }, [effective]);
  return effective;
}

/** Makes a change of theme spread out from the button that was pressed. */
export function spreadFrom(button: HTMLElement | undefined, change: () => void) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!button || calm || !document.startViewTransition) return change();
  const { left, top, width, height } = button.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  void document
    .startViewTransition(() => flushSync(change))
    .ready.then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 450, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {});
}
