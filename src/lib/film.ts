import { Cat, type Prey } from "../components/cat/cat";
import { drawBubble, drawParticle } from "../components/cat/extras";
import { Tumble, lastLetter } from "../components/cat/letter";
import { drawCat, type CoatId } from "../components/cat/rig";
import { PAPERS, drawStars, isRightToLeft, wrap, type Measure, type PaperId } from "./picture";
import { countWords } from "./stats";
import { Reel, type Moment, type Story } from "./story";

/** A page that writes itself, with the cat in the corner. */

export const FORMATS = [
  { id: "wide", label: "Wide", width: 1920, height: 1080, zoom: 1.7 },
  { id: "square", label: "Square", width: 1080, height: 1080, zoom: 1.5 },
  { id: "tall", label: "Tall", width: 1080, height: 1920, zoom: 1.6 },
] as const;

export const ROLES = [
  { id: "thief", label: "Steals" },
  { id: "extra", label: "Watches" },
  { id: "none", label: "No cat" },
] as const;

export type FormatId = (typeof FORMATS)[number]["id"];
export type RoleId = (typeof ROLES)[number]["id"];

export interface FilmOptions {
  format: FormatId;
  paper: PaperId;
  role: RoleId;
  /** Says how long it took and how many words it became. */
  facts: boolean;
  /** Says where it was written. */
  signed: boolean;
}

export interface Look {
  family: string;
  coat: CoatId;
  logo: CanvasImageSource | null;
}

const LEADING = 1.62;
/** Between paragraphs, in lines. */
const GAP = 0.5;
const SIZES = [42, 38, 34, 30, 27, 24];
/** What stays free above and below the text. */
const MARGIN = { top: 84, bottom: 118 };
/** Where the letter comes to lie: above the line at the bottom. */
const SHELF = 54;
const FADE = 46;

/** Seconds of quiet before the first word and after the last, and after the cat is done. */
const BEFORE = 1.1;
const AFTER = 2.4;
const NOTICES = 1;
const GOES_HOME = 1.6;
/** Seconds between two taps of its paws while words come in. */
const TAPS = 0.11;
/** The cat moves in steps this long, whatever the film is shown at. */
const STEP = 1 / 60;

interface Line {
  start: number;
  end: number;
  /** Down from the top of the text. */
  y: number;
  toLeft: boolean;
}

const say = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return `${Math.floor(ms / 1000)} s`;
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export class Film {
  /** How long it is going to be, give or take a moment. */
  readonly seconds: number;
  time = 0;
  private readonly width: number;
  private readonly height: number;
  private readonly zoom: number;
  private readonly column: { left: number; width: number };
  private readonly size: number;
  private readonly top: number;
  private readonly fits: boolean;
  private readonly reel: Reel;
  private readonly ending: string;
  private readonly measure: Measure;
  private readonly cat: Cat | null;

  private moment: Moment;
  private lines: Line[] = [];
  private scroll = 0;
  /** Broken lines of the paragraphs on the page; only one changes at a time. */
  private broken = new Map<string, [number, number][]>();
  private untilTap = 0;
  /** The last key, for the cat to press as well. */
  private typed = "";
  private letter: { at: number; box: Prey; tumble: Tumble; touched: boolean } | null = null;
  private asked = false;
  /** When the cat was done with it. */
  private doneAt: number | null = null;
  private words = { of: "", count: 0 };

  constructor(story: Story, ending: string, private options: FilmOptions, private look: Look) {
    const { width, height, zoom } = FORMATS.find(({ id }) => id === options.format)!;
    [this.width, this.height, this.zoom] = [width / zoom, height / zoom, zoom];
    const wide = Math.min(690, this.width - 96);
    this.column = { left: (this.width - wide) / 2, width: wide };

    const pen = document.createElement("canvas").getContext("2d")!;
    const { family } = look;
    const measureAt = (size: number): Measure => {
      return (text) => {
        pen.font = `${size}px ${family}`;
        return pen.measureText(text).width;
      };
    };
    this.ending = ending;
    this.reel = new Reel(story);
    // As large as the finished text allows.
    const room = this.height - MARGIN.top - MARGIN.bottom;
    let [size, tall] = [0, 0];
    for (size of SIZES) {
      this.measure = measureAt(size);
      this.broken.clear();
      this.size = size;
      tall = this.heightOf(this.layOut(ending));
      if (tall <= room * 0.82) break;
    }
    this.size = size;
    this.measure = measureAt(size);
    this.broken.clear();
    this.fits = tall <= room * 0.82;
    this.top = this.fits ? MARGIN.top + (room - tall) * 0.42 : MARGIN.top;

    this.cat = options.role === "none" ? null : this.newCat();
    this.moment = this.reel.at(0);
    this.lines = this.layOut(this.moment.text);
    this.seconds = BEFORE + this.reel.seconds + (this.rehearse() ?? AFTER);
  }

  get isOver() {
    if (this.doneAt !== null) return this.time > this.doneAt + GOES_HOME;
    return !this.cat?.pranking && this.time > BEFORE + this.reel.seconds + AFTER;
  }

  // ---- moving on ---------------------------------------------------------

  advance(seconds: number) {
    for (let left = seconds; left > 1e-6; left -= STEP) this.step(Math.min(left, STEP));
  }

  private step(dt: number) {
    this.time += dt;
    const before = this.moment.text;
    this.moment = this.reel.at(this.time - BEFORE);
    if (this.moment.text !== before) {
      const { text, caret } = this.moment;
      this.lines = this.layOut(text);
      this.typed = text.length < before.length ? "Backspace" : text[caret - 1] ?? "";
    }

    const isDone = this.time - BEFORE >= this.reel.seconds;
    const line = this.lineAt(isDone ? this.moment.text.trimEnd().length : this.moment.caret);
    const y = this.top + line.y - this.scroll;
    const [high, low] = [MARGIN.top, this.fits ? this.height - MARGIN.bottom - this.size : this.height * 0.6];
    const off = y > low ? y - low : y < high ? y - high : 0;
    this.scroll = Math.max(0, this.scroll + off * (1 - Math.exp(-dt * 11)));

    const { cat } = this;
    if (!cat) return;
    this.untilTap -= dt;
    if (this.moment.busy && this.untilTap <= 0) {
      cat.type(this.typed);
      this.untilTap = TAPS;
    }
    if (isDone && !this.asked && this.options.role === "thief" && this.time > BEFORE + this.reel.seconds + NOTICES) {
      this.asked = true;
      cat.dare();
    }
    const pranked = cat.pranking;
    cat.update(dt);
    if (pranked && !cat.pranking) this.doneAt = this.time;
    if (this.letter?.touched) this.letter.tumble.update(dt);
  }

  private newCat() {
    return new Cat({
      door: null,
      width: this.width,
      height: this.height,
      findPrey: () => {
        this.letter = this.findLetter();
        return this.letter?.box ?? null;
      },
      onPaw: (way, falls) => {
        if (!this.letter) return;
        this.letter.touched = true;
        if (falls) this.letter.tumble.push(way);
        else this.letter.tumble.tap(way);
      },
    });
  }

  /** How long the ending takes with the cat in it. Null if there is nothing to steal. */
  private rehearse(): number | null {
    if (this.options.role !== "thief") return null;
    const lines = this.layOut(this.ending);
    const at = lastLetter(this.ending.trimEnd());
    if (at < 0) return null;
    const line = lines.find(({ start, end }) => at >= start && at < end);
    if (!line) return null;
    const y = this.fits ? this.top + line.y : Math.min(this.top + line.y, this.height * 0.6);
    const box = { left: this.xOf(line, this.ending, at), top: y, width: this.measure(this.ending[at]), height: this.size * LEADING };
    const cat = new Cat({ door: null, width: this.width, height: this.height, findPrey: () => box });
    for (let i = 0; i < 3; i++) cat.type();
    for (let t = 0; t < 2; t += STEP) cat.update(STEP);
    if (!cat.dare()) return null;
    let took = 0;
    for (; cat.pranking && took < 30; took += STEP) cat.update(STEP);
    return NOTICES + took + GOES_HOME;
  }

  private findLetter(): Film["letter"] {
    const { text } = this.moment;
    const at = lastLetter(text.trimEnd());
    const line = at < 0 ? undefined : this.lines.find(({ start, end }) => at >= start && at < end);
    if (!line) return null;
    const height = this.size * LEADING;
    const box = { left: this.xOf(line, text, at), top: this.top + line.y - this.scroll, width: this.measure(text[at]), height };
    const floor = this.height - SHELF - (box.top + height / 2);
    return { at, box, tumble: new Tumble(box.width, this.size * 0.6, floor), touched: false };
  }

  // ---- where the words are -----------------------------------------------

  private layOut(text: string): Line[] {
    const lines: Line[] = [];
    const broken = new Map<string, [number, number][]>();
    const high = this.size * LEADING;
    let [from, y] = [0, 0];
    const paragraphs = text.split("\n");
    paragraphs.forEach((paragraph, i) => {
      const known = broken.get(paragraph) ?? this.broken.get(paragraph) ?? wrap(paragraph, this.column.width, this.measure);
      broken.set(paragraph, known);
      const toLeft = isRightToLeft(paragraph);
      for (const [start, end] of known) {
        lines.push({ start: from + start, end: from + end, y, toLeft });
        // Blank lines between paragraphs are only a gap.
        y += paragraph || i === paragraphs.length - 1 ? high : high * GAP;
      }
      from += paragraph.length + 1;
    });
    this.broken = broken;
    return lines;
  }

  private heightOf = (lines: Line[]) => lines[lines.length - 1].y + this.size * LEADING;

  private lineAt(at: number): Line {
    // From the end, where writing mostly happens.
    for (let i = this.lines.length - 1; i > 0; i--) if (this.lines[i].start <= at) return this.lines[i];
    return this.lines[0];
  }

  /** Where the letter at a place in the text begins. */
  private xOf({ start, toLeft }: Line, text: string, at: number) {
    const { left, width } = this.column;
    const along = Math.min(width, this.measure(text.slice(start, at)));
    return toLeft ? left + width - along : left + along;
  }

  // ---- drawing -----------------------------------------------------------

  /** Draws on a canvas that has the size of the format. */
  draw(ctx: CanvasRenderingContext2D) {
    const colors = PAPERS.find(({ id }) => id === this.options.paper)!;
    ctx.setTransform(this.zoom, 0, 0, this.zoom, 0, 0);
    ctx.globalAlpha = 1;
    const back = ctx.createLinearGradient(0, 0, this.width * 0.35, this.height);
    back.addColorStop(0, colors.from);
    back.addColorStop(1, colors.to);
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, this.width, this.height);
    if (this.options.paper === "night") {
      ctx.save();
      ctx.scale(1 / this.zoom, 1 / this.zoom);
      drawStars(ctx, this.width * this.zoom, this.height * this.zoom);
      ctx.restore();
    }
    this.drawText(ctx, colors.ink);
    this.drawCredits(ctx, colors.soft);
    this.drawLetter(ctx, colors.ink);
    if (this.cat) this.drawCat(ctx, this.cat, { ink: colors.ink, panel: colors.from, line: colors.soft });
  }

  private drawText(ctx: CanvasRenderingContext2D, ink: string) {
    const { text, caret, busy } = this.moment;
    const { left, width } = this.column;
    const high = this.size * LEADING;
    const letter = this.letter?.touched ? this.letter.at : -1;
    ctx.fillStyle = ink;
    ctx.font = `${this.size}px ${this.look.family}`;
    ctx.textBaseline = "alphabetic";
    for (const line of this.lines) {
      const y = this.top + line.y - this.scroll;
      const fade = this.fadeAt(y + high / 2);
      if (!fade) continue;
      ctx.globalAlpha = fade;
      ctx.textAlign = line.toLeft ? "right" : "left";
      ctx.direction = line.toLeft ? "rtl" : "ltr";
      const base = y + high / 2 + this.size * 0.32;
      const words = text.slice(line.start, line.end).trimEnd();
      if (letter >= line.start && letter < line.end) {
        ctx.fillText(text.slice(line.start, letter), left, base);
        ctx.fillText(text.slice(letter + 1, line.end).trimEnd(), this.xOf(line, text, letter + 1), base);
      } else ctx.fillText(words, line.toLeft ? left + width : left, base);
    }

    // Steady while something happens, blinking when it doesn't.
    const line = this.lineAt(caret);
    const y = this.top + line.y - this.scroll;
    if (this.letter || (!busy && this.time % 1.06 > 0.56)) return;
    ctx.globalAlpha = this.fadeAt(y + high / 2);
    ctx.fillStyle = "#e0532b";
    ctx.beginPath();
    ctx.roundRect(this.xOf(line, text, caret) + 0.5, y + high / 2 - this.size * 0.62, 2, this.size * 1.2, 1);
    ctx.fill();
  }

  /** Lines dissolve where the page ends. */
  private fadeAt(y: number) {
    const [above, below] = [(y - MARGIN.top + FADE * 1.4) / FADE, (this.height - MARGIN.bottom + FADE - y) / FADE];
    return Math.max(0, Math.min(1, above, below));
  }

  private drawLetter(ctx: CanvasRenderingContext2D, ink: string) {
    if (!this.letter?.touched) return;
    const { at, box, tumble } = this.letter;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.translate(box.left + box.width / 2 + tumble.x, box.top + box.height / 2 + tumble.y);
    ctx.rotate(tumble.angle);
    ctx.fillStyle = ink;
    ctx.font = `${this.size}px ${this.look.family}`;
    ctx.textAlign = "center";
    ctx.direction = "ltr";
    ctx.fillText(this.moment.text[at], 0, this.size * 0.32);
    ctx.restore();
  }

  private drawCat(ctx: CanvasRenderingContext2D, cat: Cat, colors: { ink: string; panel: string; line: string }) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.translate(cat.x, cat.y);
    drawCat(ctx, cat.figure(), this.look.coat);
    ctx.textBaseline = "alphabetic";
    for (const particle of cat.particles) drawParticle(ctx, particle, colors.line);
    if (cat.bubble) drawBubble(ctx, cat.bubble.text, cat.x > this.width / 2 ? -1 : 1, colors);
    ctx.restore();
  }

  private drawCredits(ctx: CanvasRenderingContext2D, soft: string) {
    const { signed, facts } = this.options;
    const { logo } = this.look;
    const { text, clock } = this.moment;
    const y = this.height - 30;
    let x = 30;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = soft;
    ctx.textAlign = "left";
    ctx.direction = "ltr";
    ctx.textBaseline = "alphabetic";
    if (signed) {
      if (logo) {
        ctx.drawImage(logo, x, y - 15, 20, 20);
        x += 27;
      }
      ctx.font = "500 15px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText("writeSimply", x, y);
      x += ctx.measureText("writeSimply").width + 16;
    }
    if (facts) {
      if (this.words.of !== text) this.words = { of: text, count: countWords(text) };
      const { count } = this.words;
      ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
      ctx.globalAlpha = 0.85;
      ctx.fillText(`${say(clock)}  ·  ${count.toLocaleString()} ${count === 1 ? "word" : "words"}`, x, y);
    }
    ctx.restore();
  }
}

