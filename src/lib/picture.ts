import { POSES, drawCat, type CoatId } from "../components/cat/rig";

/** Turns a sentence into a picture to share, with the cat sitting on the words. */

export const SHAPES = [
  { id: "wide", label: "Wide", width: 1600, height: 900 },
  { id: "square", label: "Square", width: 1600, height: 1600 },
  { id: "tall", label: "Tall", width: 1600, height: 2000 },
] as const;

export const PAPERS = [
  { id: "light", label: "Paper", from: "#fdfbf7", to: "#f4efe5", ink: "#27231e", soft: "#7a7267" },
  { id: "sepia", label: "Sepia", from: "#f7efdd", to: "#ecdfc3", ink: "#4b3f2f", soft: "#7d6c53" },
  { id: "dawn", label: "Dawn", from: "#ffe6d3", to: "#e9d5f0", ink: "#3b2a3f", soft: "#7d6480" },
  { id: "dark", label: "Dark", from: "#211f1c", to: "#141311", ink: "#ece6da", soft: "#a0998d" },
  { id: "night", label: "Night", from: "#1a2145", to: "#46315f", ink: "#f5eeff", soft: "#b3a8cf" },
] as const;

export const SITS = [
  { id: "sit", label: "Sits" },
  { id: "loaf", label: "Loafs" },
  { id: "sleep", label: "Naps" },
  { id: "none", label: "No cat" },
] as const;

export type ShapeId = (typeof SHAPES)[number]["id"];
export type PaperId = (typeof PAPERS)[number]["id"];
export type SitId = (typeof SITS)[number]["id"];

export interface PictureOptions {
  shape: ShapeId;
  paper: PaperId;
  sit: SitId;
  /** Below the text; may be empty. */
  name: string;
  /** Says where it was written. */
  signed: boolean;
}

/** The width of a text at size 1. */
export type Measure = (text: string) => number;

const LEADING = 1.38;
/** How far its front paws reach below where it is. */
const PAWS = { sit: 7, loaf: 9, sleep: 10 };
const LARGEST = 140;
const SMALLEST = 40;

/** Words with the space behind them; where there are no spaces, single characters. */
const PIECES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー][、。，．！？：；」』）】…]*\s*|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+\s*/gu;

/** Where each line of a paragraph begins and ends. An empty one has one empty line. */
export function wrap(text: string, width: number, measure: Measure): [start: number, end: number][] {
  const lines: [number, number][] = [];
  let [start, end] = [0, 0];
  const line = (to: number) => text.slice(start, to).trimEnd();
  for (const { 0: piece, index } of text.matchAll(PIECES)) {
    const next = index + piece.length;
    if (line(end) && measure(line(next)) > width) {
      lines.push([start, end]);
      start = end;
    }
    end = next;
    // A single word that is wider than the line.
    while (measure(line(end)) > width && line(end).length > 1) {
      let cut = start + line(end).length - 1;
      while (cut > start + 1 && measure(line(cut)) > width) cut--;
      lines.push([start, cut]);
      start = cut;
    }
  }
  return [...lines, [start, text.length]];
}

export const breakLines = (text: string, width: number, measure: Measure): string[] =>
  text.split("\n").flatMap((paragraph) =>
    wrap(paragraph, width, measure)
      .map(([start, end]) => paragraph.slice(start, end).trim())
      .filter(Boolean),
  );

/** The largest size at which the text fits, in lines of about the same length. */
export function layOut(text: string, width: number, height: number, measure: Measure): { size: number; lines: string[] } {
  const longest = Math.max(0, ...(text.match(PIECES) ?? []).map((piece) => measure(piece.trimEnd())));
  let size = LARGEST;
  let lines = breakLines(text, width / size, measure);
  // Rather a little smaller than with a broken word.
  while (size > SMALLEST && (lines.length * size * LEADING > height || longest > width / size)) {
    size -= 2;
    lines = breakLines(text, width / size, measure);
  }
  const room = Math.max(1, Math.floor(height / (size * LEADING)));
  if (lines.length > room) {
    lines = lines.slice(0, room);
    lines[room - 1] = `${lines[room - 1].replace(/[\s.,;:!?…]+$/, "")}…`;
    return { size, lines };
  }
  // No lonely word on the last line: as narrow as it gets without another line.
  let [low, high] = [0, width / size];
  for (let i = 0; i < 14; i++) {
    const middle = (low + high) / 2;
    if (longest <= middle && breakLines(text, middle, measure).length <= lines.length) high = middle;
    else low = middle;
  }
  return { size, lines: breakLines(text, high, measure) };
}

export const isRightToLeft = (text: string) => /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text);

/** Draws on a canvas that has the size of the chosen shape. */
export function drawPicture(
  ctx: CanvasRenderingContext2D,
  text: string,
  family: string,
  coat: CoatId,
  { shape, paper, sit, name, signed }: PictureOptions,
  logo: CanvasImageSource | null,
) {
  const { width, height } = SHAPES.find(({ id }) => id === shape)!;
  const colors = PAPERS.find(({ id }) => id === paper)!;
  const small = "ui-sans-serif, system-ui, sans-serif";

  const back = ctx.createLinearGradient(0, 0, width * 0.35, height);
  back.addColorStop(0, colors.from);
  back.addColorStop(1, colors.to);
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, width, height);
  if (paper === "night") drawStars(ctx, width, height);

  // ---- the words ---------------------------------------------------------

  const measure: Measure = (part) => {
    ctx.font = `100px ${family}`;
    return ctx.measureText(part).width / 100;
  };
  const edge = 170;
  const headroom = sit === "none" ? 130 : 300;
  const footroom = 130 + (name ? 90 : 0) + (signed ? 70 : 0);
  const { size, lines } = layOut(text, width - edge * 2, height - headroom - footroom, measure);
  const block = Math.max(...lines.map(measure)) * size;
  const tall = lines.length * size * LEADING;
  const top = headroom + (height - headroom - footroom - tall) / 2;
  const toLeft = isRightToLeft(text);
  const start = toLeft ? (width + block) / 2 : (width - block) / 2;

  ctx.fillStyle = colors.ink;
  ctx.font = `${size}px ${family}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = toLeft ? "right" : "left";
  ctx.direction = toLeft ? "rtl" : "ltr";
  const baseline = (line: number) => top + (line + 0.5) * size * LEADING + size * 0.3;
  lines.forEach((line, i) => ctx.fillText(line, start, baseline(i)));

  if (name) {
    ctx.fillStyle = colors.soft;
    ctx.font = `${Math.max(34, size * 0.42)}px ${family}`;
    ctx.fillText(`— ${name}`, start, top + tall + 74);
  }

  // ---- the cat, on the end of the first line -----------------------------

  if (sit !== "none") {
    const scale = Math.min(3.7, Math.max(2.7, size / 27));
    const half = 27 * scale;
    ctx.font = `${size}px ${family}`;
    const first = ctx.measureText(lines[0]).width;
    const inwards = Math.max(first / 2, first - half * 1.15);
    const x = start + (toLeft ? -inwards : inwards);
    // On top of the letters that are beneath it, not of a line above them all.
    const beneath = [...lines[0]].filter((_, i, all) => {
      const end = ctx.measureText(all.slice(0, i + 1).join("")).width;
      return Math.abs(end - inwards) < half * 0.8;
    });
    const rise = ctx.measureText(beneath.join("") || "x").actualBoundingBoxAscent;
    ctx.save();
    ctx.translate(x, baseline(0) - rise - PAWS[sit] * scale);
    ctx.scale(scale, scale);
    drawCat(ctx, { pose: POSES[sit], heading: Math.PI / 2 + (toLeft ? -0.5 : 0.5), sway: 0.25, steps: STILL, lookX: toLeft ? 0.5 : -0.5, lookY: 0.25, perched: true }, coat);
    if (sit === "sleep") drawDreams(ctx, colors.soft);
    ctx.restore();
  }

  // ---- where it comes from -----------------------------------------------

  if (signed) {
    ctx.font = `500 34px ${small}`;
    ctx.fillStyle = colors.soft;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    const words = "writeSimply";
    const mark = logo ? 58 : 0;
    const x = (width - ctx.measureText(words).width - mark) / 2;
    const y = height - 84;
    if (logo) ctx.drawImage(logo, x, y - 34, 44, 44);
    ctx.fillText(words, x + mark, y);
  }
}

const STILL = [[0, 0], [0, 0], [0, 0], [0, 0]] as const;

function drawDreams(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  [[-20, -40, 9], [-13, -52, 12], [-22, -66, 15]].forEach(([x, y, size]) => {
    ctx.font = `600 ${size}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText("z", x, y);
  });
}

/** The same sky every time. */
export function drawStars(ctx: CanvasRenderingContext2D, width: number, height: number) {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgb(255 248 230 / ${0.15 + next() * 0.55})`;
    ctx.beginPath();
    ctx.arc(next() * width, next() * height, 1 + next() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}
