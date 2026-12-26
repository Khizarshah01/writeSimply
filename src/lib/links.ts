import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

export const isWebLink = (text: string) => /^(https?:\/\/|mailto:)\S+$/i.test(text);

/** Accepts what people type: "example.com" and "me@example.com" work too. */
export function toLink(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  if (isWebLink(text)) return text;
  if (/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^:]+\.[^:]+:\d/.test(text)) return null;
  return /^[^@/]+@[^@/]+$/.test(text) ? `mailto:${text}` : `https://${text}`;
}

export function openLink(url: string) {
  if (!isWebLink(url)) return;
  if (isTauri()) void openUrl(url).catch(console.error);
  else window.open(url, "_blank", "noopener");
}
