import { ENTER, KEYS_TOP, KEY_COUNT, keyFor, keyPlace, type KeyboardFigure } from "./keyboard";
import type { Pose } from "./rig";

/** How high a paw waits above the keys while you write. */
const READY = 0.085;
/** Seconds a paw stays down on a key. */
const PRESS = 0.075;
/** Seconds after a key before the paws rest, and before it looks up at your words. */
const PAWS_REST = 0.55;
const LOOKS_UP = 1.1;
/** Its arms never cross: each paw stays this far on its own side. */
const APART = 0.055;
/** Where the paws lie before the first key: left, then right. */
const HOME = [12, 9];
/** Smaller than this it is out of sight. */
const SPECK = 0.12;

interface Paw {
  x: number;
  y: number;
  /** Above the keys. */
  up: number;
  key: number;
  since: number;
}

/** The cat writing along: a keyboard, and two paws that press what you press. */
export class Typing {
  private time = 0;
  /** From 0, when the keyboard is put away, to a little over 1 as it pops out. */
  private out = 0;
  private speed = 0;
  private paws = HOME.map((key): Paw => ({ ...keyPlace(key), up: 0, key, since: -Infinity }));
  private down = new Array<number>(KEY_COUNT).fill(0);
  private glow = new Array<number>(KEY_COUNT).fill(0);
  private nod = 0;
  /** Which paw was busy lately: -1 for the left, 1 for the right. */
  private lean = 0;

  strike(typed: string) {
    const key = keyFor(typed);
    const { y } = keyPlace(key);
    // Each paw keeps to its half, and they take turns in the middle.
    const [left, right] = this.paws;
    const paw = Math.abs(y) < APART + 0.005 ? (left.since > right.since ? 1 : 0) : y < 0 ? 0 : 1;
    Object.assign(this.paws[paw], { key, since: this.time });
    this.glow[key] = 1;
    this.nod = key === ENTER ? 1.8 : 1;
    this.lean += ((paw ? 1 : -1) - this.lean) * 0.5;
  }

  /** `wanted`: it sits in its corner while you write. `calm`: without popping in and out. */
  update(dt: number, wanted: boolean, calm = false) {
    this.time += dt;
    if (calm) this.out = wanted ? 1 : 0;
    else {
      const [pull, drag] = wanted ? [420, 24] : [900, 60];
      for (let left = dt; left > 0; left -= 1 / 120) {
        const step = Math.min(left, 1 / 120);
        this.speed += (((wanted ? 1 : 0) - this.out) * pull - this.speed * drag) * step;
        this.out = Math.max(0, this.out + this.speed * step);
      }
    }

    const writing = this.pause < PAWS_REST;
    for (const [i, paw] of this.paws.entries()) {
      const isDown = this.time - paw.since < PRESS;
      const to = keyPlace(paw.key);
      const swift = 1 - Math.exp(-dt * 55);
      paw.x += (to.x - paw.x) * swift;
      paw.y += ((i ? Math.max(APART, to.y) : Math.min(-APART, to.y)) - paw.y) * swift;
      paw.up += ((isDown || !writing ? 0 : READY) - paw.up) * (1 - Math.exp(-dt * (isDown ? 80 : writing ? 24 : 9)));
    }
    for (let i = 0; i < KEY_COUNT; i++) {
      const held = this.paws.some((paw) => paw.key === i && this.time - paw.since < PRESS + 0.01);
      this.down[i] += ((held ? 1 : 0) - this.down[i]) * (1 - Math.exp(-dt * (held ? 90 : 26)));
      if (!held) this.glow[i] *= Math.exp(-dt * 9);
    }
    this.nod *= Math.exp(-dt * 13);
    if (!writing) this.lean *= Math.exp(-dt * 5);
  }

  /** Seconds since the last key. */
  private get pause() {
    return this.time - Math.max(...this.paws.map(({ since }) => since));
  }

  get isOut() {
    return this.out > 0.5;
  }

  /** It looks at the keys while it types, then up at what you wrote. */
  get watchesKeys() {
    return this.isOut && this.pause < LOOKS_UP;
  }

  /** Where its eyes are while it watches the keys, from -1 to 1. */
  get lookX() {
    return -this.lean * 0.45;
  }

  /** Whether anything still moves quickly. */
  get lively() {
    return this.out > 0.01 && (this.pause < LOOKS_UP + 0.5 || Math.abs(this.speed) > 0.05);
  }

  /** What the rest of its body does meanwhile. */
  get posture(): Partial<Pose> {
    return { tailUp: 0.35, tailBend: 0.16, tailTurn: -0.2, headX: 0.085, headZ: 0.56 };
  }

  get gaze(): Partial<Pose> {
    return { headPitch: this.watchesKeys ? 0.08 : 0.36, headTilt: this.lean * 0.05 };
  }

  /** Puts its paws on the keys. */
  place(pose: Pose) {
    const reach = Math.min(1, this.out * 1.4 - 0.4);
    if (reach <= 0) return;
    const [left, right] = this.paws;
    const to = { leftX: left.x, leftY: left.y, leftZ: KEYS_TOP + left.up, rightX: right.x, rightY: right.y, rightZ: KEYS_TOP + right.up };
    for (const key of Object.keys(to) as (keyof typeof to)[]) pose[key] += (to[key] - pose[key]) * reach;
    pose.headZ -= this.nod * 0.014 * reach;
    pose.chestZ -= this.nod * 0.008 * reach;
  }

  get keyboard(): KeyboardFigure | undefined {
    return this.out > SPECK ? { size: this.out, down: this.down, glow: this.glow } : undefined;
  }
}
