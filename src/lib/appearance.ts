export const THEMES = [
  { id: "light", label: "Paper" },
  { id: "sepia", label: "Sepia" },
  { id: "dark", label: "Dark" },
  { id: "auto", label: "Auto" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const FONTS = [
  { id: "serif", label: "Serif", family: '"Iowan Old Style", Charter, "Source Serif 4", Georgia, serif' },
  { id: "sans", label: "Sans", family: 'ui-sans-serif, system-ui, "Segoe UI", Ubuntu, sans-serif' },
  { id: "mono", label: "Mono", family: 'ui-monospace, "SF Mono", "Cascadia Code", "Ubuntu Mono", Consolas, monospace' },
  { id: "typewriter", label: "Typewriter", family: '"American Typewriter", "Courier Prime", "Courier New", monospace' },
];

/** What "Surprise me" picks from. */
export const SURPRISE_FONTS = ["Cursive", "Verdana", "Georgia", "Courier New", "Ubuntu", "Ubuntu Mono"];

export const WIDTHS = [
  { id: "narrow", label: "Narrow", width: "34rem" },
  { id: "medium", label: "Medium", width: "44rem" },
  { id: "wide", label: "Wide", width: "60rem" },
] as const;

export type WidthId = (typeof WIDTHS)[number]["id"];

/** What stays lit in focus mode while the rest dims. */
export const FOCUS_ON = [
  { id: "sentence", label: "Sentence" },
  { id: "paragraph", label: "Paragraph" },
  { id: "page", label: "Everything" },
] as const;

export type FocusOn = (typeof FOCUS_ON)[number]["id"];

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 40;

/** Notes from the first release name fonts directly, such as "Monospace". */
export function fontId(font: string): string {
  const name = font.toLowerCase();
  return name === "monospace" ? "mono" : (FONTS.find((f) => f.id === name)?.id ?? font);
}

export function fontFamily(font: string): string {
  const known = FONTS.find((f) => f.id === fontId(font));
  if (known) return known.family;
  return font.toLowerCase() === "cursive" ? "cursive" : `"${font.replace(/["\\]/g, "")}", serif`;
}
