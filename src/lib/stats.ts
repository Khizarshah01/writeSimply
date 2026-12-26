/** Net words written per local day, keyed "2026-12-25". */
export type DayLog = Record<string, number>;

const WORD = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
/** Scripts written without spaces between words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

let segmenter: Intl.Segmenter | undefined;

export function countWords(text: string): number {
  if (UNSPACED.test(text) && "Segmenter" in Intl) {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "word" });
    let words = 0;
    for (const part of segmenter.segment(text)) if (part.isWordLike) words++;
    return words;
  }
  return text.match(WORD)?.length ?? 0;
}

/** At 230 words a minute, a typical pace for prose. */
export function readingTime(words: number): string {
  const minutes = Math.round(words / 230);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysBefore(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days);
}

/** Cutting words lowers today's count, but a day never goes below zero. */
export function addWords(log: DayLog, date: Date, words: number): DayLog {
  const key = dayKey(date);
  return { ...log, [key]: Math.max(0, (log[key] ?? 0) + words) };
}

/** Days in a row with writing. Today only counts once something is written. */
export function streak(log: DayLog, today: Date): number {
  const wrote = (daysAgo: number) => (log[dayKey(daysBefore(today, daysAgo))] ?? 0) > 0;
  let start = wrote(0) ? 0 : 1;
  let length = 0;
  while (wrote(start + length)) length++;
  return length;
}

export interface Summary {
  total: number;
  activeDays: number;
  best: { day: string; words: number } | null;
}

export function summarize(log: DayLog): Summary {
  const days = Object.entries(log).filter(([, words]) => words > 0);
  const best = days.reduce<Summary["best"]>(
    (top, [day, words]) => (top && top.words >= words ? top : { day, words }),
    null,
  );
  return { total: days.reduce((sum, [, words]) => sum + words, 0), activeDays: days.length, best };
}

/** Reads a stored log, dropping anything that isn't a day with a count. */
export function parseLog(json: string | null): DayLog {
  try {
    const days = JSON.parse(json ?? "{}").days ?? {};
    return Object.fromEntries(
      Object.entries(days).filter(
        (entry): entry is [string, number] =>
          /^\d{4}-\d{2}-\d{2}$/.test(entry[0]) && Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}
