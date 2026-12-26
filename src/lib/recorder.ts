import { Soon } from "./soon";

/**
 * Remembers how a note is written, for people who asked for it, so that it can
 * be played back. Kept as lines of JSON that are only ever added to:
 *
 *     {"text":"The sea","at":1798275618603}     what was there when writing began
 *     [420,7,0," went"]                         420 ms later, " went" came in at 7
 */

/** After so many milliseconds, so many characters went at this place, and these came. */
export type Splice = [wait: number, at: number, removed: number, added: string];

/** One sitting: the text as it was, and what happened to it. */
export interface Sitting {
  text: string;
  at: number;
  splices: Splice[];
}

/** Close enough to see hesitation; a typo caught at once is nobody's business. */
const LOOK = { wait: 120, limit: 300 };

const isLow = (text: string, at: number) => (text.charCodeAt(at) & 0xfc00) === 0xdc00;

/** What turns one text into the other, or null if they are the same. */
export function difference(before: string, after: string): { at: number; removed: number; added: string } | null {
  if (before === after) return null;
  const least = Math.min(before.length, after.length);
  let start = 0;
  while (start < least && before[start] === after[start]) start++;
  let end = 0;
  while (end < least - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  // Never half an emoji.
  if (start && (isLow(before, start) || isLow(after, start))) start--;
  if (end && (isLow(before, before.length - end) || isLow(after, after.length - end))) end--;
  return { at: start, removed: before.length - end - start, added: after.slice(start, after.length - end) };
}

export class Recorder {
  /** The text as last seen; null while nobody is looking. */
  private last: string | null = null;
  private since = 0;
  private began = false;
  private lines: string[] = [];
  private read: () => string = () => "";
  private lookSoon = new Soon(() => this.look(this.read()), LOOK.wait, LOOK.limit);

  constructor(private isOn: () => boolean) {}

  /** Another note is being written from here on. */
  open(text: string) {
    this.lookSoon.cancel();
    this.lines = [];
    this.last = text;
    this.began = false;
  }

  edited(read: () => string) {
    this.read = read;
    if (this.isOn()) return this.lookSoon.ask();
    // What was written meanwhile is not on record, so start afresh after it.
    this.open("");
    this.last = null;
  }

  look(text: string) {
    this.lookSoon.cancel();
    if (!this.isOn()) return;
    const now = Date.now();
    const change = this.last === null ? null : difference(this.last, text);
    if (this.last !== null && !change) return;
    if (!this.began) {
      this.lines.push(JSON.stringify({ text: this.last ?? text, at: now }));
      this.since = now;
      this.began = true;
    }
    if (change) this.lines.push(JSON.stringify([now - this.since, change.at, change.removed, change.added]));
    this.since = now;
    this.last = text;
  }

  /** Hands over what is new since the last time. */
  take(): string {
    const { waiting } = this;
    this.lines = [];
    return waiting;
  }

  /** What has not been handed over yet. */
  get waiting(): string {
    return this.lines.map((line) => `${line}\n`).join("");
  }

  /** Something is missing from the record, so the next change starts a new sitting. */
  lost() {
    this.lines = [];
    this.began = false;
  }
}

/** Reads a recording, passing over whatever is damaged. */
export function parseRecording(lines: string | null): Sitting[] {
  const sittings: Sitting[] = [];
  for (const line of (lines ?? "").split("\n")) {
    if (!line) continue;
    try {
      const entry = JSON.parse(line);
      if (typeof entry?.text === "string") {
        sittings.push({ text: entry.text, at: Number(entry.at) || 0, splices: [] });
        continue;
      }
      const [wait, at, removed, added] = entry;
      const isSound = [wait, at, removed].every((n) => Number.isInteger(n) && n >= 0) && typeof added === "string";
      if (isSound) sittings[sittings.length - 1]?.splices.push([wait, at, removed, added]);
    } catch {
      // Half a line, from a computer that went out while writing it.
    }
  }
  return sittings;
}
