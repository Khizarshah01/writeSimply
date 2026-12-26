/**
 * The keyboard the cat types on. It lies on the ground in front of its feet:
 * `u` runs along it, to the right as you look at it, and `v` away from the cat,
 * towards you. Units are the cat's own, as in the rig.
 */

const WIDE = 0.6;
const DEEP = 0.27;
/** How far in front of the cat it starts. */
const FROM = 0.18;
const CASE_TALL = 0.045;
const KEY_TALL = 0.034;
const RIM = 0.026;
const GAP = 0.013;

const COLORS = {
  top: "#d9cfbf", side: "#b3a692",
  key: "#fffdf7", keySide: "#cfc4b2",
  enter: "#e8623d", enterSide: "#b8432a",
  lit: "#ffc9a8",
};

/** From the far side of the cat to its feet, in key widths. */
const ROWS = [
  [1, 1, 1, 1, 1, 1, 1, 1],
  [1.35, 1, 1, 1, 1, 1, 1.65],
  [1.35, 1.1, 3.2, 1.1, 1.25],
];
const BACKSPACE = 7;
export const ENTER = 14;
const SPACE = 17;

interface Key {
  u: number;
  v: number;
  wide: number;
  deep: number;
}

const KEYS: Key[] = ROWS.flatMap((row, r) => {
  const deep = (DEEP - RIM * 2 + GAP) / ROWS.length;
  const unit = (WIDE - RIM * 2 + GAP) / row.reduce((a, b) => a + b);
  let u = -WIDE / 2 + RIM;
  return row.map((width) => {
    const key = { u, v: DEEP - RIM - deep * (r + 1) + GAP, wide: width * unit - GAP, deep: deep - GAP };
    u += width * unit;
    return key;
  });
});
export const KEY_COUNT = KEYS.length;

/** The key for what was typed, about where it is on yours. */
export function keyFor(typed: string): number {
  if (typed === "Enter" || typed === "\n") return ENTER;
  if (typed === "Backspace") return BACKSPACE;
  if (typed === " ") return SPACE;
  const letter = typed.toLowerCase();
  // Your four rows share its two.
  for (const [r, letters] of ["1234567890", "qwertyuiop", "asdfghjkl;'", "zxcvbnm,./"].entries()) {
    const at = letter ? letters.indexOf(letter) : -1;
    if (at < 0) continue;
    const along = at / letters.length;
    return r < 2 ? Math.floor(along * BACKSPACE) : ROWS[0].length + Math.floor(along * (ROWS[1].length - 1));
  }
  // Other alphabets get a key as well, and always the same one.
  return (letter.codePointAt(0) ?? 0) % BACKSPACE;
}

/** As far to the side as its arms go comfortably. */
const REACH = 0.185;
/** How high its paws are when they rest on the keys. */
export const KEYS_TOP = CASE_TALL + KEY_TALL + 0.03;

/** Where a paw goes to press a key, in the cat's own space. */
export function keyPlace(index: number) {
  const { u, v, wide, deep } = KEYS[index];
  return { x: FROM + v + deep / 2 - 0.012, y: Math.max(-REACH, Math.min(REACH, -(u + wide / 2))) };
}

export interface KeyboardFigure {
  /** From 0, when it is put away, to 1. */
  size: number;
  /** How far down each key is, and how much it still glows, from 0 to 1. */
  down: readonly number[];
  glow: readonly number[];
}

/** From the cat's space to the screen, on the ground. */
type Project = (x: number, y: number, z: number) => { x: number; y: number };

/** The outline and the shadow are only added to the path; `draw` paints. */
export function keyboardShape(ctx: CanvasRenderingContext2D, project: Project, { size, down, glow }: KeyboardFigure) {
  /** Adds a flat rounded rectangle at a height to the path. */
  const slab = ({ u, v, wide, deep }: Key, z: number, round: number) => {
    const middle = FROM + DEEP / 2;
    const place = (atU: number, atV: number) => project(middle + (atV - DEEP / 2) * size, -atU * size, z * size);
    const [o, a, b] = [place(0, 0), place(1, 0), place(0, 1)];
    ctx.save();
    ctx.transform(a.x - o.x, a.y - o.y, b.x - o.x, b.y - o.y, o.x, o.y);
    ctx.roundRect(u, v, wide, deep, round);
    ctx.restore();
  };
  const fill = (color: string, add: () => void) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    add();
    ctx.fill();
  };
  const block = (shape: Key, from: number, to: number, round: number, side: string, top: string) => {
    fill(side, () => {
      for (let i = 0; i < 4; i++) slab(shape, from + ((to - from) * i) / 4, round);
    });
    fill(top, () => slab(shape, to, round));
  };
  const whole: Key = { u: -WIDE / 2, v: 0, wide: WIDE, deep: DEEP };
  const keys: Key = { u: -WIDE / 2 + RIM, v: RIM, wide: WIDE - RIM * 2, deep: DEEP - RIM * 2 };

  return {
    outline() {
      for (const z of [0, CASE_TALL / 2, CASE_TALL]) slab(whole, z, 0.045);
      slab(keys, CASE_TALL + KEY_TALL * 0.7, 0.045);
    },
    shadow() {
      slab({ u: whole.u - 0.02, v: -0.05, wide: WIDE + 0.04, deep: DEEP + 0.1 }, 0, 0.07);
    },
    draw() {
      block(whole, 0, CASE_TALL, 0.045, COLORS.side, COLORS.top);
      // From the cat outwards, so that nearer keys cover the ones behind them.
      for (let i = KEYS.length - 1; i >= 0; i--) {
        const top = CASE_TALL + KEY_TALL * (1 - 0.72 * down[i]);
        const [side, face] = i === ENTER ? [COLORS.enterSide, COLORS.enter] : [COLORS.keySide, COLORS.key];
        block(KEYS[i], CASE_TALL, top, 0.016, side, face);
        if (glow[i] < 0.02) continue;
        ctx.save();
        ctx.globalAlpha *= glow[i];
        fill(COLORS.lit, () => slab(KEYS[i], top, 0.016));
        ctx.restore();
      }
    },
  };
}
