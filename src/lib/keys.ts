export const IS_MAC = /mac/i.test(navigator.platform);

const NAMES: Record<string, string> = { escape: "Esc" };
const MAC_SYMBOLS: Record<string, string> = { mod: "⌘", shift: "⇧", alt: "⌥" };

/** Shows "mod+shift+f" the way the system would: ⇧⌘F or Ctrl+Shift+F. */
export function showKeys(keys: string): string {
  const parts = keys.split("+").map((part) => part || "+");
  const key = parts.pop()!;
  const name = NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1));
  if (IS_MAC) return [...parts].reverse().map((part) => MAC_SYMBOLS[part]).join("") + name;
  return [...parts.map((part) => (part === "mod" ? "Ctrl" : part[0].toUpperCase() + part.slice(1))), name].join("+");
}

export function pressed(event: KeyboardEvent, keys: string): boolean {
  const parts = keys.split("+").map((part) => part || "+");
  const key = parts.pop()!;
  const mod = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  return (
    mod === parts.includes("mod") &&
    event.shiftKey === parts.includes("shift") &&
    event.altKey === parts.includes("alt") &&
    event.key.toLowerCase() === key
  );
}
