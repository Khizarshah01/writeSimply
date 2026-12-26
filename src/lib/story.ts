import { difference, type Sitting } from "./recorder";

/** Turns a recording into something worth watching: what happens, and how fast. */

/** One thing that happens to the text. */
export interface Beat {
  at: number;
  removed: number;
  added: string;
  /** Milliseconds of thought before it. */
  wait: number;
  /** Something happened off the record: another day, or an earlier version put back. */
  jump?: boolean;
}

export interface Story {
  opening: string;
  beats: Beat[];
}

/** A longer pause was not spent writing. */
const LONGEST_THOUGHT = 2 * 60 * 1000;

const apply = (text: string, { at, removed, added }: Beat) => text.slice(0, at) + added + text.slice(at + removed);

/**
 * Everything that happened, up to the text as it is now. Without `deleted` it is
 * told as if every word that is gone had never been written.
 */
export function tell(sittings: Sitting[], ending: string, deleted: boolean): Story {
  const opening = sittings[0]?.text ?? ending;
  const beats: Beat[] = [];
  let text = opening;
  const add = (beat: Beat) => {
    beats.push(beat);
    text = apply(text, beat);
  };
  const jumpTo = (to: string) => {
    const change = difference(text, to);
    if (change) add({ ...change, wait: 0, jump: true });
  };
  for (const sitting of sittings) {
    jumpTo(sitting.text);
    for (const [wait, at, removed, added] of sitting.splices) {
      const start = Math.min(at, text.length);
      add({ at: start, removed: Math.min(removed, text.length - start), added, wait: Math.min(wait, LONGEST_THOUGHT) });
    }
  }
  jumpTo(ending);
  return deleted ? { opening, beats } : withoutDeleted(opening, beats);
}

function withoutDeleted(opening: string, beats: Beat[]): Story {
  type Letter = { is: string; stays: boolean };
  const letters = (text: string): Letter[] => text.split("").map((is) => ({ is, stays: false }));
  const first = letters(opening);
  const added = beats.map((beat) => letters(beat.added));
  const play = (visit?: (now: Letter[], beat: Beat, i: number) => void) => {
    const now = [...first];
    beats.forEach((beat, i) => {
      visit?.(now, beat, i);
      now.splice(beat.at, beat.removed, ...added[i]);
    });
    return now;
  };
  for (const letter of play()) letter.stays = true;

  const staying = (of: Letter[]) => of.filter((letter) => letter.stays).map((letter) => letter.is).join("");
  const kept: Beat[] = [];
  let wait = 0;
  play((now, beat, i) => {
    wait += beat.wait;
    const text = staying(added[i]);
    if (!text) return;
    let at = 0;
    for (let j = 0; j < beat.at; j++) if (now[j].stays) at++;
    kept.push({ at, removed: 0, added: text, wait, jump: beat.jump });
    wait = 0;
  });
  return { opening: staying(first), beats: kept };
}

/** Seconds a letter takes when there is time enough. */
const LETTER = 0.042;
/** More than anyone types between two looks, so it was pasted. */
const PASTED = 60;

/** How long a beat takes, measured in letters: the pause before it, taking away, and writing. */
function lengthOf({ wait, removed, added, jump }: Beat): [pause: number, taking: number, writing: number] {
  const pause = jump ? 10 : wait < 1200 ? 0 : Math.min(26, 5 + 5 * Math.log2(wait / 1200));
  return [pause, Math.min(removed * 0.6, 14), added.length > PASTED ? 14 : added.length];
}

export interface Moment {
  text: string;
  caret: number;
  /** Milliseconds of writing so far. */
  clock: number;
  busy: "writing" | "taking" | null;
}

/** Slow enough to read at both ends, and as fast as it takes in between. */
const EASE = { start: 1.4, end: 2, ramp: 2.4 };

/** Plays a story in a bearable time. Quick when asked for one moment after another. */
export class Reel {
  readonly seconds: number;
  /** Where each beat begins, in letters. */
  private starts: number[] = [];
  private lengths: ReturnType<typeof lengthOf>[];
  private total = 0;
  private top = 1 / LETTER;
  private next = 0;
  private text: string;
  private caret: number;
  private clock = 0;

  constructor(private story: Story) {
    this.lengths = story.beats.map(lengthOf);
    for (const length of this.lengths) {
      this.starts.push(this.total);
      this.total += length[0] + length[1] + length[2];
    }
    const natural = this.total * LETTER;
    this.seconds = Math.min(natural, 4 + 3.2 * Math.log10(Math.max(1, this.total)));
    if (natural > this.seconds) {
      const { start, end, ramp } = EASE;
      this.top += (this.total - this.seconds / LETTER) / (this.seconds - start - end - ramp);
    }
    this.text = story.opening;
    this.caret = story.opening.length;
  }

  /** How far into the story, in letters, after so many seconds. */
  private reach(t: number): number {
    const steady = 1 / LETTER;
    /** What the ramp has added up to, for a slope that is smooth at both ends. */
    const area = (from: number) => {
      const x = (t - from) / EASE.ramp;
      return x <= 0 ? 0 : x >= 1 ? (x - 0.5) * EASE.ramp : (x ** 3 - x ** 4 / 2) * EASE.ramp;
    };
    return steady * t + (this.top - steady) * (area(EASE.start) - area(this.seconds - EASE.end - EASE.ramp));
  }

  at(seconds: number): Moment {
    const { beats, opening } = this.story;
    const now = seconds >= this.seconds ? this.total : this.reach(Math.max(0, seconds));
    if (this.next > 0 && now < this.starts[this.next - 1]) {
      this.next = this.clock = 0;
      this.text = opening;
      this.caret = opening.length;
    }
    const end = (i: number) => this.starts[i] + this.lengths[i][0] + this.lengths[i][1] + this.lengths[i][2];
    while (this.next < beats.length && end(this.next) <= now + 1e-9) {
      const beat = beats[this.next++];
      this.text = apply(this.text, beat);
      this.caret = beat.at + beat.added.length;
      this.clock += beat.wait;
    }
    const { text, caret, clock } = this;
    const beat = beats[this.next];
    if (!beat || seconds < 0) return { text, caret, clock, busy: null };
    const [pause, taking, writing] = this.lengths[this.next];
    const into = now - this.starts[this.next];
    if (into < pause) return { text, caret, clock: clock + (beat.wait * into) / pause, busy: null };
    const { at, removed, added } = beat;
    if (into < pause + taking) {
      const left = at + whole(text.slice(at, at + removed), removed * (1 - (into - pause) / taking));
      return { text: text.slice(0, left) + text.slice(at + removed), caret: left, clock: clock + beat.wait, busy: "taking" };
    }
    const come = whole(added, writing ? (added.length * (into - pause - taking)) / writing : 0);
    return { text: text.slice(0, at) + added.slice(0, come) + text.slice(at + removed), caret: at + come, clock: clock + beat.wait, busy: "writing" };
  }
}

/** So many characters, and never half an emoji. */
function whole(text: string, count: number): number {
  const n = Math.min(text.length, Math.ceil(count));
  return (text.charCodeAt(n) & 0xfc00) === 0xdc00 ? n + 1 : n;
}
