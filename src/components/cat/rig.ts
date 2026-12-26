/**
 * The cat's body. A small skeleton in three dimensions, drawn as flat rounded
 * shapes, so it can face any way and move between any two poses without images.
 *
 * In the cat's own space x is forwards, y is to its right and z is up. One unit
 * is about its height; feet stand at z = 0.
 */

import { keyboardShape, type KeyboardFigure } from "./keyboard";

export const COATS = {
  black: { label: "Black", fur: "#221f24", far: "#36323a", light: "#221f24", mark: null, ear: "#5b4a55", eye: "#f2b632", line: "#f2b632", nose: "#8a6a72", edge: "#ffffff" },
  ginger: { label: "Ginger", fur: "#ee9444", far: "#d67c30", light: "#fff0db", mark: "#cf6f24", ear: "#f7bfa6", eye: "#5f8f3a", line: "#6b3713", nose: "#c9605a", edge: "#ffffff" },
  grey: { label: "Grey", fur: "#8b919c", far: "#737985", light: "#f3f3f1", mark: null, ear: "#dfb3b3", eye: "#e2c044", line: "#343841", nose: "#c27f84", edge: "#ffffff" },
  white: { label: "White", fur: "#fffdf8", far: "#e8e1d5", light: "#fffdf8", mark: null, ear: "#f4bdbd", eye: "#4f9fd0", line: "#5b5148", nose: "#e08a8a", edge: "#b9ae9f" },
} as const;

export type CoatId = keyof typeof COATS;
export const isCoat = (id: string): id is CoatId => id in COATS;

/** Pixels per unit. */
export const SIZE = 84;

export const STAND = {
  hipX: -0.17, hipZ: 0.26, hipR: 0.145,
  chestX: 0.12, chestZ: 0.27, chestR: 0.135,
  headX: 0.24, headY: 0, headZ: 0.49, headYaw: 0, headPitch: 0.2, headTilt: 0,
  leftX: 0.16, leftY: -0.075, leftZ: 0.04,
  rightX: 0.16, rightY: 0.075, rightZ: 0.04,
  backX: -0.2, backY: 0.085, backZ: 0.04,
  tailUp: 0.7, tailBend: 0.13, tailTurn: 0,
  eyes: 1, smile: 0, mouth: 0,
  pitch: 0, roll: 0, lift: 0,
  /** Big round pupils. */
  wide: 0,
  /** The scruff, pulled up by a hand. */
  pinch: 0,
};

export type Pose = typeof STAND;

const SIT: Pose = {
  ...STAND,
  hipX: -0.09, hipZ: 0.16, hipR: 0.17, chestX: 0.03, chestZ: 0.31, chestR: 0.13,
  headX: 0.07, headZ: 0.55, leftX: 0.13, rightX: 0.13, leftY: -0.055, rightY: 0.055,
  backX: 0.05, backY: 0.14, tailUp: -0.6, tailBend: 0.08, tailTurn: 0.38,
};

const LOAF: Pose = {
  ...SIT,
  hipX: -0.13, hipZ: 0.15, chestX: 0.08, chestZ: 0.15, chestR: 0.145, headX: 0.17, headZ: 0.36,
  leftX: 0.19, rightX: 0.19, backX: -0.02, backY: 0.12, tailTurn: 0.42,
};

export const POSES = {
  stand: STAND,
  sit: SIT,
  loaf: LOAF,
  sleep: { ...LOAF, headX: 0.19, headY: 0.07, headZ: 0.22, headTilt: 0.45, headPitch: 0, eyes: 0, tailTurn: 0.5 },
  run: { ...STAND, chestZ: 0.25, headX: 0.29, headZ: 0.42, tailUp: 0.25, tailBend: 0.05 },
  stalk: { ...STAND, hipZ: 0.23, chestZ: 0.16, headX: 0.28, headZ: 0.29, tailUp: 0.1, tailBend: 0.12 },
  stretch: { ...STAND, hipZ: 0.34, chestX: 0.13, chestZ: 0.15, headX: 0.27, headZ: 0.27, leftX: 0.4, rightX: 0.4, tailUp: 1.1, eyes: 0, mouth: 0.5 },
  leftPaw: { ...SIT, leftX: 0.27, leftY: -0.1, leftZ: 0.46, headTilt: 0.14 },
  rightPaw: { ...SIT, rightX: 0.27, rightY: 0.1, rightZ: 0.46, headTilt: -0.14 },
  paws: { ...SIT, chestZ: 0.36, headZ: 0.6, leftX: 0.14, leftY: -0.24, leftZ: 0.56, rightX: 0.14, rightY: 0.24, rightZ: 0.56 },
  ball: {
    ...STAND,
    hipX: -0.06, hipZ: 0.2, hipR: 0.19, chestX: 0.05, chestZ: 0.2, chestR: 0.19, headX: 0.09, headZ: 0.25, headPitch: -0.5,
    leftX: 0.12, leftZ: 0.08, rightX: 0.12, rightZ: 0.08, backX: 0, backZ: 0.05, tailUp: -1.4, tailBend: -0.3, eyes: 0,
  },
  held: {
    ...STAND,
    hipX: 0.02, hipZ: 0.2, hipR: 0.15, chestX: -0.01, chestZ: 0.4, chestR: 0.125, headX: 0.05, headZ: 0.62, headPitch: 0.16,
    leftX: 0.13, leftY: -0.18, leftZ: 0.33, rightX: 0.13, rightY: 0.18, rightZ: 0.33, backX: 0.17, backY: 0.15, backZ: 0.05,
    tailUp: -1.2, tailBend: -0.24, wide: 1, pinch: 1,
  },
  fallen: { ...STAND, leftX: 0.24, rightX: 0.2, backX: -0.27, headZ: 0.45, tailUp: 0, tailBend: 0.1, roll: 1.45, lift: -0.05, eyes: 0 },
} satisfies Record<string, Pose>;

export type PoseId = keyof typeof POSES;

export interface Figure {
  pose: Pose;
  /** Where it faces on screen, in radians: 0 is right, a quarter turn is towards you. */
  heading: number;
  sway: number;
  /** How far each foot is off its place: front left, front right, back left, back right. */
  steps: readonly (readonly [forward: number, up: number])[];
  /** Where the pupils point, from -1 to 1. */
  lookX: number;
  lookY: number;
  /** How far it swings from the hand that holds it, in radians. */
  swing?: number;
  /** Sits on something that takes no shadow. */
  perched?: boolean;
  /** What it types on, when it does. */
  keyboard?: KeyboardFigure;
}

type Point = readonly [x: number, y: number, z: number];

const HEAD = 0.185;
/** How far above the ground the viewer is. */
const TILT = Math.PI / 6;
const DOWN = Math.sin(TILT);
const UP = Math.cos(TILT);
const COLLAR = "#e0532b";
const TAIL_BONES = 8;

const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sum = (o: Point, ...parts: [Point, number][]): Point =>
  parts.reduce<Point>((p, [v, k]) => [p[0] + v[0] * k, p[1] + v[1] * k, p[2] + v[2] * k], o);

/** Where a hand holds it: the scruff, pulled up between the ears. */
const gripOf = (p: Pose): Point => [p.headX - 0.1, 0, p.headZ + HEAD + 0.08 * p.pinch];

/** The same place on screen, in pixels from where the cat stands. */
export function grip(p: Pose, heading: number) {
  const [x, , z] = gripOf(p);
  return { x: x * Math.cos(heading) * SIZE, y: (x * Math.sin(heading) * DOWN - (z + p.lift) * UP) * SIZE };
}

/** Adds the outline of two joined circles to the path. */
function limb(ctx: CanvasRenderingContext2D, x1: number, y1: number, r1: number, x2: number, y2: number, r2: number) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length <= Math.abs(r1 - r2) + 0.01) {
    const [x, y, r] = r1 > r2 ? [x1, y1, r1] : [x2, y2, r2];
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
    return;
  }
  const along = Math.atan2(y2 - y1, x2 - x1);
  const open = Math.acos((r1 - r2) / length);
  ctx.moveTo(x1 + Math.cos(along + open) * r1, y1 + Math.sin(along + open) * r1);
  ctx.arc(x1, y1, r1, along + open, along - open);
  ctx.arc(x2, y2, r2, along - open, along + open);
  ctx.closePath();
}

/** Draws the cat standing at the origin. */
export function drawCat(ctx: CanvasRenderingContext2D, { pose: p, heading, sway, steps, lookX, lookY, swing = 0, perched, keyboard }: Figure, coat: CoatId) {
  const colors = COATS[coat];
  const [ch, sh] = [Math.cos(heading), Math.sin(heading)];
  const [cp, sp] = [Math.cos(p.pitch), Math.sin(p.pitch)];
  const [cr, sr] = [Math.cos(p.roll), Math.sin(p.roll)];

  /** From the cat's space to the room: tumbling, then turning. */
  const turn = ([x, y, z]: Point): Point => {
    z -= 0.2;
    [y, z] = [y * cr - z * sr, y * sr + z * cr];
    [x, z] = [x * cp + z * sp, z * cp - x * sp];
    return [x * ch - y * sh, x * sh + y * ch, z + 0.2 + p.lift];
  };
  const hand = grip(p, heading);
  const flat = (point: Point) => {
    const [x, y, z] = turn(point);
    const at = { x: x * SIZE, y: (y * DOWN - z * UP) * SIZE, near: y * UP + z * DOWN };
    if (!swing) return at;
    // The further below the hand, the further it swings, so the body bends.
    const angle = swing * (0.65 + 0.7 * Math.max(0, (at.y - hand.y) / SIZE));
    const [dx, dy, c, s] = [at.x - hand.x, at.y - hand.y, Math.cos(angle), Math.sin(angle)];
    return { x: hand.x + dx * c - dy * s, y: hand.y + dx * s + dy * c, near: at.near };
  };

  // ---- the ground --------------------------------------------------------

  const height = Math.max(0, p.lift);
  ctx.fillStyle = `rgb(0 0 0 / ${0.09 / (1 + height * 5)})`;
  ctx.beginPath();
  ctx.ellipse(0, 1, SIZE * 0.28 * (1 - height * 0.5), SIZE * 0.125 * (1 - height * 0.5), 0, 0, Math.PI * 2);
  if (!perched) ctx.fill();
  // It lies on the ground, whatever the cat does.
  const board = keyboard && keyboardShape(ctx, (x, y, z) => ({ x: (x * ch - y * sh) * SIZE, y: ((x * sh + y * ch) * DOWN - z * UP) * SIZE }), keyboard);
  if (board) {
    ctx.beginPath();
    board.shadow();
    ctx.fill();
  }

  // ---- the parts ---------------------------------------------------------

  const parts: { near: number; fill: string; outline: (grow: number) => void; detail?: () => void }[] = [];
  const add = (a: Point, ra: number, b: Point, rb: number, fill: string, detail?: () => void, nearer = 0) => {
    const [from, to] = [flat(a), flat(b)];
    parts.push({
      near: (from.near + to.near) / 2 + nearer,
      fill,
      detail,
      outline: (grow) => limb(ctx, from.x, from.y, ra * SIZE + grow, to.x, to.y, rb * SIZE + grow),
    });
  };

  const hip: Point = [p.hipX, 0, p.hipZ];
  const chest: Point = [p.chestX, 0, p.chestZ];
  const head: Point = [p.headX, p.headY, p.headZ];
  const middle = flat([0, 0, 0.2]).near;

  add(hip, p.hipR, chest, p.chestR, colors.fur, () => stripes());

  const leg = (side: number, from: Point, place: Point, [forward, up]: Figure["steps"][number], thick: number) => {
    const foot = sum(place, [[forward, 0, up], 1]);
    const isFar = flat([from[0], from[1] + side * 0.06, from[2]]).near < middle - 0.02;
    add(from, thick, foot, 0.047, isFar ? colors.far : colors.fur);
    if (colors.light !== colors.fur) add(foot, 0.049, foot, 0.049, colors.light, undefined, 0.02);
  };
  leg(-1, [p.chestX + 0.02, -0.06, p.chestZ - 0.05], [p.leftX, p.leftY, p.leftZ], steps[0], 0.062);
  leg(1, [p.chestX + 0.02, 0.06, p.chestZ - 0.05], [p.rightX, p.rightY, p.rightZ], steps[1], 0.062);
  const arms = board ? parts.slice(1) : [];
  leg(-1, [p.hipX - 0.02, -0.075, p.hipZ - 0.05], [p.backX, -p.backY, p.backZ], steps[2], 0.075);
  leg(1, [p.hipX - 0.02, 0.075, p.hipZ - 0.05], [p.backX, p.backY, p.backZ], steps[3], 0.075);

  let bone: Point = [p.hipX - p.hipR * 0.7, 0, p.hipZ + p.hipR * 0.35];
  for (let i = 1; i <= TAIL_BONES; i++) {
    const up = p.tailUp + p.tailBend * i;
    const aside = p.tailTurn * i + sway * i * 0.12;
    let next = sum(bone, [[-Math.cos(up) * Math.cos(aside), Math.cos(up) * Math.sin(aside), Math.sin(up)], 0.066]);
    if (Math.abs(p.roll) + Math.abs(p.pitch) + p.lift < 0.1) next = [next[0], next[1], Math.max(0.04, next[2])];
    const fill = i === TAIL_BONES ? (colors.light === colors.fur ? colors.fur : colors.light) : colors.mark && i % 3 === 0 ? colors.mark : colors.fur;
    add(bone, 0.042 - i * 0.0012, next, 0.042 - (i + 1) * 0.0012, fill);
    bone = next;
  }

  // ---- the head ----------------------------------------------------------

  const [cy, sy] = [Math.cos(p.headYaw), Math.sin(p.headYaw)];
  const [ct, st] = [Math.cos(p.headPitch), Math.sin(p.headPitch)];
  const front: Point = [ct * cy, ct * sy, st];
  const level: Point = [-sy, cy, 0];
  const over: Point = [-st * cy, -st * sy, ct];
  const right = sum([0, 0, 0], [level, Math.cos(p.headTilt)], [over, Math.sin(p.headTilt)]);
  const top = sum([0, 0, 0], [over, Math.cos(p.headTilt)], [level, -Math.sin(p.headTilt)]);

  // Its arms move in front of it while it types, but not over the bell.
  const above = board ? 0.16 : 0;
  add(chest, p.chestR * 0.85, mix(chest, head, 0.7), 0.12, colors.fur, () => collar(), above);

  for (const side of [-1, 1]) {
    const axis = sum([0, 0, 0], [right, side * 0.56], [top, 0.83]);
    const root = sum(head, [axis, HEAD * 0.72]);
    const tip = sum(head, [axis, HEAD * 1.72], [front, 0.01]);
    add(root, 0.08, tip, 0.014, colors.fur, () => {
      const facing = towards(front);
      if (facing < 0.15) return;
      const [a, b] = [flat(sum(root, [front, 0.045], [axis, 0.03])), flat(sum(tip, [axis, -0.035], [front, 0.012]))];
      ctx.fillStyle = colors.ear;
      ctx.beginPath();
      limb(ctx, a.x, a.y, 0.04 * SIZE * Math.min(1, facing + 0.3), b.x, b.y, 0.006 * SIZE);
      ctx.fill();
    }, above);
  }
  if (p.pinch > 0.05) add([p.headX - 0.08, 0, p.headZ + 0.06], 0.1, gripOf(p), 0.026, colors.fur, undefined, -0.08);
  add(sum(head, [right, -0.03]), HEAD, sum(head, [right, 0.03]), HEAD, colors.fur, () => face(), 0.06 + above);

  /** How much a direction in the cat's space points at the viewer. */
  function towards(direction: Point): number {
    const [a, b] = [flat([0, 0, 0]), flat(direction)];
    return b.near - a.near;
  }

  /** Draws on the skin of the head, where units are the cat's own. */
  function onHead(yaw: number, pitch: number, draw: () => void) {
    const normal = sum([0, 0, 0], [front, Math.cos(pitch) * Math.cos(yaw)], [right, Math.cos(pitch) * Math.sin(yaw)], [top, Math.sin(pitch)]);
    if (towards(normal) < 0.1) return;
    const spot = sum(head, [normal, HEAD], [right, Math.sin(yaw) * 0.03]);
    const across = sum([0, 0, 0], [front, -Math.sin(yaw)], [right, Math.cos(yaw)]);
    const upwards = sum([0, 0, 0], [front, -Math.sin(pitch) * Math.cos(yaw)], [right, -Math.sin(pitch) * Math.sin(yaw)], [top, Math.cos(pitch)]);
    // A small step, as a swinging body isn't straight.
    const step = 0.02;
    const [o, a, u] = [flat(spot), flat(sum(spot, [across, step])), flat(sum(spot, [upwards, step]))];
    ctx.save();
    ctx.transform((a.x - o.x) / step, (a.y - o.y) / step, (o.x - u.x) / step, (o.y - u.y) / step, o.x, o.y);
    draw();
    ctx.restore();
  }

  function face() {
    if (colors.mark) {
      ctx.fillStyle = colors.mark;
      for (const yaw of [-0.28, 0, 0.28]) {
        onHead(yaw, 0.85, () => {
          ctx.beginPath();
          ctx.ellipse(0, 0, 0.014, 0.05, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
    if (colors.light !== colors.fur) {
      onHead(0, -0.36, () => {
        ctx.fillStyle = colors.light;
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.088, 0.062, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    for (const side of [-1, 1]) onHead(side * 0.47, 0.02, () => eye(side));
    onHead(0, -0.24, () => {
      ctx.fillStyle = colors.nose;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.019, 0.013, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    onHead(0, -0.42, () => {
      if (p.mouth > 0.08) {
        ctx.fillStyle = "#d9626b";
        ctx.beginPath();
        ctx.ellipse(0, 0.008, 0.026, 0.036 * p.mouth, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (coat !== "black") {
        ctx.strokeStyle = colors.line;
        ctx.lineWidth = 0.011;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(-0.02, -0.012, 0.02, 0.1, Math.PI - 0.4);
        ctx.moveTo(0.038, -0.004);
        ctx.arc(0.02, -0.012, 0.02, 0.4, Math.PI - 0.1);
        ctx.stroke();
      }
    });
  }

  function eye(side: number) {
    if (p.eyes < 0.25) {
      // Closed: a curve, upwards when content.
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 0.016;
      ctx.lineCap = "round";
      ctx.beginPath();
      if (p.smile > 0.5) ctx.arc(0, 0.03, 0.042, Math.PI + 0.35, -0.35);
      else ctx.arc(0, -0.022, 0.042, 0.35, Math.PI - 0.35);
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.05, 0.056 * p.eyes, 0, 0, Math.PI * 2);
    ctx.fillStyle = colors.eye;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = "#17141a";
    ctx.beginPath();
    ctx.ellipse(lookX * 0.016 - side * 0.004, lookY * 0.014, 0.027 + 0.012 * p.wide, 0.043, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(lookX * 0.016 - 0.012, lookY * 0.014 - 0.018, 0.0105 + 0.004 * p.wide, 0, Math.PI * 2);
    ctx.fill();
  }

  /** A line around the body, drawn only where the viewer can see it. */
  function band(centre: Point, radius: number, axis: Point, from: number, to: number, color: string, width: number) {
    const length = Math.hypot(axis[0], axis[2]) || 1;
    const outwards: Point = [-axis[2] / length, 0, axis[0] / length];
    ctx.strokeStyle = color;
    ctx.lineWidth = width * SIZE;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= 24; i++) {
      const angle = from + ((to - from) * i) / 24;
      const normal = sum([0, 0, 0], [outwards, Math.cos(angle)], [[0, 1, 0], Math.sin(angle)]);
      if (towards(normal) < 0.02) {
        drawing = false;
        continue;
      }
      const at = flat(sum(centre, [normal, radius]));
      if (drawing) ctx.lineTo(at.x, at.y);
      else ctx.moveTo(at.x, at.y);
      drawing = true;
    }
    ctx.stroke();
  }

  function stripes() {
    if (!colors.mark) return;
    const spine = sum(chest, [hip, -1]);
    for (const t of [0.05, 0.4, 0.75]) {
      band(mix(hip, chest, t), p.hipR + (p.chestR - p.hipR) * t - 0.012, spine, -0.75, 0.75, colors.mark, 0.032);
    }
  }

  function collar() {
    const neck = sum(head, [chest, -1]);
    const centre = mix(chest, head, 0.26);
    band(centre, 0.116, neck, -Math.PI, Math.PI, COLLAR, 0.034);
    const length = Math.hypot(neck[0], neck[2]) || 1;
    const ahead: Point = [neck[2] / length, 0, -neck[0] / length];
    if (towards(ahead) < 0.1) return;
    const bell = flat(sum(centre, [ahead, 0.125], [neck, -0.12]));
    ctx.fillStyle = "#f4c542";
    ctx.beginPath();
    ctx.arc(bell.x, bell.y, 0.026 * SIZE, 0, Math.PI * 2);
    ctx.fill();
  }

  if (board) {
    parts.push({
      // Only the paws reach over it, so all of the cat comes after.
      near: -Infinity,
      fill: "transparent",
      // Its light edge is drawn on its own below.
      outline: (grow) => {
        if (!grow) board.outline();
      },
      detail: () => {
        board.draw();
        // The light edge again, where the paws are over the keys.
        ctx.save();
        ctx.beginPath();
        board.outline();
        ctx.clip();
        ctx.fillStyle = colors.edge;
        ctx.beginPath();
        for (const arm of arms) arm.outline(1.1);
        ctx.fill("nonzero");
        ctx.restore();
      },
    });
  }

  // ---- drawing -----------------------------------------------------------

  // One light edge around the whole cat keeps it clear of the text beneath.
  if (board) {
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = coat === "white" ? 2.4 : 4;
    ctx.lineJoin = "round";
    ctx.beginPath();
    board.outline();
    ctx.stroke();
  }
  ctx.fillStyle = colors.edge;
  ctx.beginPath();
  for (const part of parts) part.outline(coat === "white" ? 1.2 : 2);
  ctx.fill("nonzero");

  parts.sort((a, b) => a.near - b.near);
  for (const part of parts) {
    ctx.fillStyle = part.fill;
    ctx.beginPath();
    part.outline(0);
    ctx.fill();
    part.detail?.();
  }
}
