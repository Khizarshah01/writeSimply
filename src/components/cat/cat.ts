import { POSES, SIZE, STAND, grip, type Figure, type Pose, type PoseId } from "./rig";
import { Typing } from "./typing";

/**
 * What the cat does. It follows the pointer without covering it, keeps out of
 * the way of someone who is typing, and naps when nothing happens. It can be
 * picked up by the scruff, and it knocks a letter off the page now and then.
 *
 * Knows nothing of the page: it is told what happens, and `update` moves time on.
 */

/** The pointer rests this far from the middle of the cat, so it stays in sight. */
const REACH = 60;
const REACH_WHILE_SELECTING = 105;
/** From the ground up to the middle of the cat, in pixels. */
const MIDDLE = 26;

/** Seconds it lets the pointer be on it before stepping aside: time to catch it. */
const PATIENCE = 0.9;
/** How far above the ground it is held, in units of the body. */
const HANG = 0.25;
/** Seconds of being held still before it purrs. */
const CONTENT = 1.3;

const TOP_SPEED = 1100;
const TROT = 420;
const RUNS_FROM = 260;

/** Running, a foot is on the ground for this part of a stride, and reaches this far either way. */
const PLANTED = 0.27;
const REACHES = 0.19;
/** The way it covers in one stride, in units of the body, so that its feet don't slide. */
const STRIDE = { walking: 0.5, running: (2 * REACHES) / PLANTED };
/** What it only does standing still. */
const STANDING: readonly string[] = ["leftPaw", "rightPaw", "paws", "stretch"] satisfies Act[];

/** Keystrokes before it leaves for the corner. */
const TYPING_AFTER = 3;
/** Seconds without anything happening. */
const GOES_TO_CORNER = 6;
const LIES_DOWN = 10;
const SLEEPS = 16;

/** Seconds after the last word before it gets ideas, and between two of them. */
const GETS_IDEAS = 20;
const BEHAVES = 180;
/** How far from a letter it sits down, in pixels: as far as its paw reaches. */
const BESIDE = { x: 31, y: 19 };
/** Creeps up on it along the line from here, so that you see its face. */
const CREEPS_FROM = 170;
/** Seconds after sitting down at which its paw comes down. The last one counts. */
const TAPS = [0.8, 2.15, 3.9];
const PRANK_LASTS = 6.7;

type Act = "leftPaw" | "rightPaw" | "paws" | "stretch" | "spin" | "purr" | "meow" | "jump" | "land";
const LASTS: Record<Act, number> = { leftPaw: 0.42, rightPaw: 0.42, paws: 0.75, stretch: 0.95, spin: 2.3, purr: 2.2, meow: 0.8, jump: 0.55, land: 0.65 };

export type Sound = "meow" | "purr";

export interface Particle {
  kind: "heart" | "z" | "star";
  x: number;
  y: number;
  age: number;
  life: number;
  drift: number;
}

/** A letter within reach, in pixels. */
export type Prey = Pick<DOMRect, "left" | "top" | "width" | "height">;

interface Prank {
  prey: Prey;
  /** Where it sits: 1 is to the right of the letter, -1 to the left. */
  side: 1 | -1;
  /** When it sat down there; null while on its way. */
  since: number | null;
  creeps: boolean;
  taps: number;
  /** You asked for it, so moving the pointer doesn't put it off. */
  dared: boolean;
}

interface Options {
  /** Where it comes in, or null to start asleep in the corner. */
  door: { x: number; y: number } | null;
  width: number;
  height: number;
  /** For people who asked for less motion: it keeps to its corner. */
  calm?: boolean;
  onSound?: (sound: Sound, pitch: number) => void;
  /** A letter it could knock off, if there is one. */
  findPrey?: () => Prey | null;
  /** The paw comes down on that letter, moving to the right (1) or left (-1). */
  onPaw?: (way: number, falls: boolean) => void;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** The short way round from one angle to another. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const NO_STEPS: Figure["steps"] = [[0, 0], [0, 0], [0, 0], [0, 0]];

/** Front left, front right, back left, back right: diagonal pairs when walking, front and back pairs when running. */
const FEET = [
  { x: STAND.leftX, walks: 0, runs: PLANTED / 2 + 0.54 },
  { x: STAND.rightX, walks: Math.PI, runs: PLANTED / 2 + 0.46 },
  { x: STAND.backX, walks: Math.PI, runs: PLANTED / 2 + 0.04 },
  { x: STAND.backX, walks: 0, runs: PLANTED / 2 - 0.04 },
];

/** Where a running foot is: planted while the body passes over it, then forward through the air. */
function bounding(strides: number): readonly [forward: number, up: number] {
  const at = strides - Math.floor(strides);
  if (at < PLANTED) return [REACHES * (1 - (2 * at) / PLANTED), 0];
  const swing = ((at - PLANTED) / (1 - PLANTED)) * Math.PI;
  return [-REACHES * Math.cos(swing), Math.sin(swing) * 0.09];
}

export class Cat {
  x: number;
  y: number;
  heading = Math.PI / 2 + 0.5;
  bubble: { text: string; until: number } | null = null;
  particles: Particle[] = [];
  dancing = false;
  /** Whether it may knock letters off by itself. */
  playful = false;
  time = 0;
  /** Above the ground, in units of the body. */
  height = 0;

  private pose: Pose;
  private vx = 0;
  private vy = 0;
  private pointer: { x: number; y: number } | null;
  private inCorner: boolean;
  private moving = false;
  private act: { name: Act; since: number } | null = null;
  private lastInput = 0;
  private restingSince = 0;
  private keys = 0;
  private typing = new Typing();
  private rolling = { until: -1, angle: 0, speed: 0 };
  private selecting = false;
  private pressedAt: { x: number; y: number } | null = null;
  private wiggle = { x: 0, way: 0, turns: [] as number[], path: 0, coolUntil: 0 };
  private phase = 0;
  private stride = 0;
  private gallop = 0;
  private blinkAt = 2;
  private nextParticle = 0;
  private quietUntil = 0;
  /** The hand that holds it, and how far the scruff still is from it. */
  private hand: { x: number; y: number; vx: number; vy: number; offX: number; offY: number; since: number; stillSince: number; purrAt: number } | null = null;
  private swing = { angle: 0, speed: 0 };
  private stretch = { by: 0, speed: 0 };
  private falling = 0;
  private dizzy = false;
  private climbing = false;
  private flail = 0;
  /** When the pointer last was at a polite distance. */
  private politeAt = 0;
  private prank: Prank | null = null;
  /** You have written since its last prank. */
  private wrote = false;
  private behavesUntil = 0;

  constructor(private options: Options) {
    const { door, calm } = options;
    this.pointer = door && { ...door };
    this.inCorner = !door || !!calm;
    const start = this.inCorner ? this.corner() : this.inside(door!.x, door!.y + MIDDLE + 10);
    this.x = start.x;
    this.y = start.y;
    if (door) {
      this.pose = { ...STAND };
      this.react("hello");
    } else {
      this.pose = { ...POSES.sleep };
      this.lastInput = this.restingSince = -SLEEPS;
    }
  }

  // ---- what it notices ---------------------------------------------------

  resize(width: number, height: number) {
    this.options.width = width;
    this.options.height = height;
    this.callOff();
    if (this.hand) return;
    if (this.inCorner && !this.moving) Object.assign(this, this.corner());
    Object.assign(this, this.inside(this.x, this.y));
  }

  move(x: number, y: number) {
    const from = this.pointer ?? { x, y };
    if (this.hand) {
      this.pointer = { x, y };
      this.lastInput = this.time;
      this.feelShaking(x - from.x, y - from.y);
      return;
    }
    // A nudge of the desk is not a reason to get up.
    if ((this.inCorner || this.prank) && this.pointer && Math.hypot(x - from.x, y - from.y) < 4) return;
    this.pointer = { x, y };
    if (this.prank?.dared) return;
    this.wake();
    this.keys = 0;
    if (!this.options.calm) this.inCorner = false;
    if (this.pressedAt && Math.hypot(x - this.pressedAt.x, y - this.pressedAt.y) > 12) this.selecting = true;
    this.feelShaking(x - from.x, y - from.y);
  }

  press(button: "left" | "right") {
    if (this.pointer) this.pressedAt = { ...this.pointer };
    this.wake();
    this.start(button === "left" ? "leftPaw" : "rightPaw");
  }

  release() {
    this.pressedAt = null;
    this.selecting = false;
    if (!this.hand) return;
    this.vx = clamp(this.hand.vx * 0.4, -450, 450);
    this.vy = clamp(this.hand.vy * 0.4, -450, 450);
    this.hand = null;
    this.act = null;
    this.falling = 0;
    this.climbing = true;
    this.inCorner = !!this.options.calm;
    this.keys = 0;
    this.lastInput = this.time;
  }

  get held() {
    return !!this.hand;
  }

  /** Whether the cat is at this place on screen. */
  covers(x: number, y: number) {
    const tall = this.pose.headZ * 73 + 24;
    return ((x - this.x) / 27) ** 2 + ((y - (this.y + 3 - tall / 2)) / (tall / 2)) ** 2 < 1;
  }

  /** Picks it up by the scruff, if it is there. */
  grab(x: number, y: number): boolean {
    if (!this.covers(x, y)) return false;
    const at = this.scruff();
    const now = this.time;
    this.hand = { x, y, vx: 0, vy: 0, offX: this.x + at.x - x, offY: this.y + at.y - y, since: now, stillSince: now, purrAt: 0 };
    this.pointer = { x, y };
    this.act = null;
    this.rolling.until = -1;
    this.moving = this.dizzy = false;
    this.vx = this.vy = 0;
    this.swing.speed = x < this.x ? 3 : -3;
    this.stretch.speed = 7;
    this.wake();
    this.start("meow");
    this.say(1.45);
    return true;
  }

  doublePress() {
    this.start("paws");
  }

  scroll(distance: number) {
    this.wake();
    if (this.options.calm || this.inCorner || this.hand) return;
    this.act = null;
    this.rolling.until = this.time + 0.35;
    this.rolling.speed = clamp(this.rolling.speed + distance * 0.05, -16, 16);
  }

  /** `typed` is the key, as the browser names it. */
  type(typed = "") {
    this.wake();
    this.wrote = true;
    if (this.hand) return;
    this.keys++;
    if (this.keys >= TYPING_AFTER) this.inCorner = true;
    this.typing.strike(typed);
  }

  react(moment: "hello" | "saved" | "celebrate" | "larger" | "smaller") {
    this.wake();
    if (moment === "celebrate") {
      this.start("jump");
      this.throwHearts(7);
    } else if (moment === "hello") this.start("jump");
    else this.start("meow");
    this.say(moment === "larger" ? 0.78 : moment === "smaller" ? 1.45 : 1);
  }

  /** Sends it to a letter. False if there is none, or it isn't in the mood. */
  dare(): boolean {
    return this.scheme(true);
  }

  private scheme(dared: boolean): boolean {
    this.wrote = false;
    const prey = this.hand || this.options.calm ? null : this.options.findPrey?.();
    if (!prey) return false;
    // From the right, so that what you wrote stays in sight.
    const side = prey.left + prey.width + BESIDE.x + 34 < this.options.width ? 1 : -1;
    this.prank = { prey, side, since: null, creeps: false, taps: 0, dared };
    this.behavesUntil = this.time + BEHAVES;
    this.inCorner = false;
    this.act = null;
    this.start("stretch");
    return true;
  }

  /** Caught: it goes back to its corner as if nothing had happened. */
  callOff() {
    if (!this.prank) return;
    this.prank = null;
    this.inCorner = true;
    // It is wide awake, whatever the time says.
    this.nextParticle = 1.5;
  }

  get pranking() {
    return !!this.prank;
  }

  /** Seconds since you last did something. */
  get idle() {
    return this.time - this.lastInput;
  }

  private wake() {
    const slept = this.time - this.lastInput > SLEEPS && !this.moving && !this.prank;
    this.callOff();
    this.lastInput = this.time;
    if (slept && this.time > 0) this.start("stretch");
  }

  /** Back and forth quickly: gently is petting, hard makes it dizzy. */
  private feelShaking(dx: number, dy: number) {
    const w = this.wiggle;
    w.path += Math.hypot(dx, dy);
    w.x += dx;
    const way = Math.sign(dx);
    if (way && way !== w.way) {
      if (Math.abs(w.x - dx) > 18) w.turns.push(this.time);
      w.way = way;
      w.x = dx;
    }
    if (!w.turns.length) w.path = 0;
    const first = w.turns[0] ?? this.time;
    if (this.time - first > 0.9) {
      w.turns.shift();
      w.path *= 0.75;
    }
    if (w.turns.length < 5 || this.time < w.coolUntil) return;
    const speed = w.path / Math.max(0.1, this.time - first);
    w.turns = [];
    w.path = 0;
    w.coolUntil = this.time + 3;
    if (speed > 2000 && !this.options.calm) {
      if (this.hand) this.dizzy = true;
      else this.start("spin");
    } else {
      this.start("purr");
      this.options.onSound?.("purr", 1);
    }
  }

  private start(name: Act) {
    if (this.act?.name === "spin" && this.time - this.act.since < LASTS.spin) return;
    if (this.options.calm && (name === "jump" || name === "spin")) name = "meow";
    if (this.hand && name !== "purr") name = "meow";
    this.act = { name, since: this.time };
  }

  private say(pitch: number) {
    if (this.time < this.quietUntil) return;
    this.quietUntil = this.time + 0.7;
    const text = pitch > 1.2 ? "mew" : pitch < 0.9 ? "MEOW" : "meow";
    this.bubble = { text, until: this.time + 1.3 };
    this.options.onSound?.("meow", pitch);
  }

  // ---- what it does ------------------------------------------------------

  get asleep() {
    return this.inCorner && !this.moving && !this.act && !this.hand && this.time - this.lastInput > SLEEPS;
  }

  update(dt: number) {
    this.time += dt;
    const { idle } = this;
    if (idle > GOES_TO_CORNER && !this.selecting && !this.prank) this.inCorner = true;
    if (idle > GETS_IDEAS && this.inCorner && !this.moving && this.playful && this.wrote && this.time > this.behavesUntil) this.scheme(false);
    if (this.act && this.time - this.act.since > LASTS[this.act.name]) this.act = null;

    if (this.hand) {
      this.settle(dt, idle);
      this.dangle(Math.max(dt, 1 / 240), this.hand);
    } else {
      this.fall(dt);
      this.walk(dt);
      this.settle(dt, idle);
    }
    if (this.prank) this.carryOn(this.prank);
    this.typing.update(dt, this.wantsKeyboard, this.options.calm);
    this.think(dt);
  }

  /** In its corner while you write, until it lies down. */
  private get wantsKeyboard() {
    const settled = this.inCorner && !this.moving && !this.height && this.time - this.restingSince > 0.12;
    return settled && this.keys >= TYPING_AFTER && this.idle < LIES_DOWN && !this.hand && !this.prank && this.act?.name !== "stretch";
  }

  private carryOn(prank: Prank) {
    if (prank.since === null) {
      if (this.moving || this.act) return;
      if (prank.creeps) prank.since = this.time;
      prank.creeps = true;
      return;
    }
    const since = this.time - prank.since;
    if (since > TAPS[prank.taps]) {
      prank.taps++;
      this.options.onPaw?.(-prank.side, prank.taps === TAPS.length);
    }
    if (since > 5.1 && since < 5.2) this.bubble = { text: "mew?", until: this.time + 1.4 };
    if (since > PRANK_LASTS) this.callOff();
  }

  private scruff() {
    return grip({ ...this.pose, lift: this.pose.lift + this.height }, this.heading);
  }

  /** Hangs from the hand like a wet sock, and swings when it moves. */
  private dangle(dt: number, hand: NonNullable<Cat["hand"]>) {
    const { x, y } = this.pointer!;
    const ease = 1 - Math.exp(-dt * 25);
    const pushX = (((x - hand.x) / dt - hand.vx) * ease) / dt;
    const pushY = (((y - hand.y) / dt - hand.vy) * ease) / dt;
    hand.vx += pushX * dt;
    hand.vy += pushY * dt;
    [hand.x, hand.y] = [x, y];
    if (Math.hypot(hand.vx, hand.vy) > 90) hand.stillSince = this.time;

    this.height += (HANG - this.height) * (1 - Math.exp(-dt * 12));
    hand.offX *= Math.exp(-dt * 14);
    hand.offY *= Math.exp(-dt * 14);
    const at = this.scruff();
    this.x = x + hand.offX - at.x;
    this.y = y + hand.offY - at.y;

    const { swing, stretch } = this;
    const sideways = clamp(pushX, -9000, 9000) * 0.0072;
    const upwards = clamp(-pushY, -9000, 9000) * 0.012;
    for (let left = dt; left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      swing.speed += (sideways * Math.cos(swing.angle) - 95 * Math.sin(swing.angle) - 3.2 * swing.speed) * step;
      swing.angle = clamp(swing.angle + swing.speed * step, -1.15, 1.15);
      stretch.speed += (upwards - 170 * stretch.by - 8 * stretch.speed) * step;
      stretch.by = clamp(stretch.by + stretch.speed * step, -0.35, 1);
    }

    // It paddles when lifted or whirled around, then goes limp.
    const kicks = this.time - hand.since < 0.9 || Math.hypot(hand.vx, hand.vy) > 700;
    this.flail += ((kicks && !this.options.calm ? 1 : 0) - this.flail) * (1 - Math.exp(-dt * 7));

    if (this.time - hand.stillSince > CONTENT && this.time > hand.purrAt && !this.dizzy) {
      hand.purrAt = this.time + 5;
      this.start("purr");
      this.options.onSound?.("purr", 1);
    }
  }

  private fall(dt: number) {
    this.swing.angle *= Math.exp(-dt * 14);
    this.stretch.by *= Math.exp(-dt * 14);
    this.flail *= Math.exp(-dt * 7);
    this.swing.speed = this.stretch.speed = 0;
    if (!this.height) return;
    this.falling += 15 * dt;
    this.height -= this.falling * dt;
    if (this.height > 0) return;
    this.height = this.falling = 0;
    this.politeAt = this.time;
    // Too much whirling around, and it lands on its side.
    if (this.dizzy) this.act = { name: "spin", since: this.time - 0.75 };
    else this.start("land");
    this.dizzy = false;
  }

  private walk(dt: number) {
    const [dx, dy, far] = this.wayAhead();
    // Starting takes more than stopping, or it would fidget at the edge.
    this.moving = far > (this.moving ? (this.prank ? 1 : 3) : this.prank ? 2 : this.inCorner ? 6 : 22);
    const act = this.act?.name;
    const busy = act && (act === "spin" || act === "land" || ((far < 170 || this.prank) && act !== "jump"));
    // With a long way to go it doesn't wave: it would run with its paw in the air.
    if (this.moving && !busy && act && STANDING.includes(act)) this.act = null;
    // It creeps up on a letter.
    const top = this.prank ? (this.prank.creeps ? 80 : 250) : this.inCorner ? TROT : TOP_SPEED;
    const speed = this.moving && !busy && !this.height ? clamp(far * 5, this.prank ? 10 : 45, top) : 0;
    const length = Math.hypot(dx, dy) || 1;
    const ease = 1 - Math.exp(-dt * 10);
    this.vx += ((dx / length) * speed - this.vx) * ease;
    this.vy += ((dy / length) * speed - this.vy) * ease;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const room = this.inside(this.x, this.y);
    // Let go over the edge, it climbs back in instead of leaping.
    const pull = this.climbing ? 1 - Math.exp(-dt * 12) : 1;
    this.x += (room.x - this.x) * pull;
    this.y += (room.y - this.y) * pull;
    if (Math.hypot(room.x - this.x, room.y - this.y) < 1) this.climbing = false;
  }

  /** Which way to go, and how far. */
  private wayAhead(): [dx: number, dy: number, far: number] {
    if (this.prank) {
      const { prey, side, creeps } = this.prank;
      const beside = prey.width / 2 + BESIDE.x + (creeps ? 0 : CREEPS_FROM);
      const spot = this.inside(prey.left + prey.width / 2 + side * beside, prey.top + prey.height / 2 + BESIDE.y);
      const [dx, dy] = [spot.x - this.x, spot.y - this.y];
      return [dx, dy, Math.hypot(dx, dy)];
    }
    if (this.inCorner || !this.pointer) {
      const corner = this.corner();
      const [dx, dy] = [corner.x - this.x, corner.y - this.y];
      return [dx, dy, Math.hypot(dx, dy)];
    }
    const [dx, dy] = [this.pointer.x - this.x, this.pointer.y - (this.y - MIDDLE)];
    const away = Math.hypot(dx, dy);
    const reach = this.selecting ? REACH_WHILE_SELECTING : REACH;
    if (away >= reach - 12) this.politeAt = this.time;
    else if (!this.selecting && this.time - this.politeAt < PATIENCE) return [0, 0, 0];
    // Under the pointer it steps aside, to the roomier half of the window.
    if (away < 1) return [this.x < this.options.width / 2 ? 1 : -1, 0, reach];
    // It is quicker to step aside than to come closer.
    return away < reach - 12 ? [-dx, -dy, reach - away + 12] : [dx, dy, Math.max(0, away - reach)];
  }

  private settle(dt: number, idle: number) {
    const speed = Math.hypot(this.vx, this.vy);
    const rolls = this.time < this.rolling.until;
    const act = this.act?.name;
    const since = this.act ? this.time - this.act.since : 0;
    if (speed > 25) this.restingSince = this.time;
    const rested = this.time - this.restingSince;

    let id: PoseId;
    if (this.hand) id = "held";
    else if (act === "spin") id = since < 0.75 ? "stand" : since < 1.95 ? "fallen" : "sit";
    else if (act === "stretch" || act === "leftPaw" || act === "rightPaw" || act === "paws") id = act;
    else if (act === "jump" || this.height) id = "stand";
    else if (act === "land") id = "sit";
    else if (rolls) id = "ball";
    else if (this.prank && this.prank.since === null) id = this.prank.creeps ? "stalk" : "stand";
    else if (this.selecting) id = "stalk";
    else if (speed > RUNS_FROM) id = "run";
    else if (rested < 0.3 && act !== "purr") id = "stand";
    else if (this.inCorner && idle > SLEEPS) id = "sleep";
    else if (this.inCorner && idle > LIES_DOWN) id = "loaf";
    else id = "sit";
    const goal: Pose = { ...POSES[id] };

    if (act === "purr") Object.assign(goal, { eyes: 0, smile: 1, headTilt: Math.sin(this.time * 5) * 0.16 });
    if (act === "meow" || act === "jump") Object.assign(goal, { mouth: since < 0.5 ? 1 : 0, headPitch: 0.42 });
    if (act === "land") Object.assign(goal, { eyes: since < 0.4 ? 0 : 1, headYaw: Math.sin(since * 30) * 0.55 * (1 - since / LASTS.land) });
    if (this.hand) {
      const content = this.time - this.hand.stillSince > CONTENT;
      goal.headPitch = POSES.held.headPitch;
      if (content || this.dizzy) goal.eyes = 0;
      if (content) goal.smile = 1;
    }
    if (this.bubble && this.time < this.bubble.until - 0.8) goal.mouth = 1;
    if (this.dancing && (id === "sit" || id === "loaf")) goal.headTilt = Math.sin(this.time * 5.2) * 0.17;

    if (this.typing.isOut && id === "sit") Object.assign(goal, this.typing.posture, act ? null : this.typing.gaze);

    // Where to look: ahead when walking, otherwise at the pointer.
    let facing = this.heading;
    if (this.hand) facing = Math.PI / 2 + 0.2 - this.swing.angle * 0.4;
    else if (this.prank?.creeps) facing = Math.PI / 2 + this.prank.side * 1.2;
    else if (speed > 25) facing = Math.atan2(this.vy, this.vx);
    else if (this.inCorner) facing = Math.PI / 2 + (this.typing.keyboard ? 0.26 : 0.55);
    else if (this.pointer) {
      const side = this.pointer.x < this.x ? 1 : -1;
      facing = Math.PI / 2 + side * 0.6;
    }
    if (act === "spin" && since < 0.75) this.heading += dt * 17;
    else this.heading += turnTo(this.heading, facing) * (1 - Math.exp(-dt * 9));
    if (this.prank) this.toy(goal, this.prank);
    else if (this.pointer && speed < 25 && !this.inCorner && id !== "sleep" && !goal.roll && !this.hand && act !== "land") {
      const at = Math.atan2(this.pointer.y - (this.y - MIDDLE - 16), this.pointer.x - this.x);
      goal.headYaw = clamp(turnTo(this.heading, at), -0.75, 0.75);
      goal.headPitch += clamp((this.y - 40 - this.pointer.y) / 160, -0.25, 0.35);
    }

    if (this.time > this.blinkAt && goal.eyes) {
      goal.eyes = 0.1;
      if (this.time > this.blinkAt + 0.13) this.blinkAt = this.time + 2 + Math.random() * 4;
    }

    const quick = act === "leftPaw" || act === "rightPaw" || act === "paws" || act === "land" || this.prank?.since ? 24 : 13;
    for (const key of Object.keys(goal) as (keyof Pose)[]) {
      const rate = key === "eyes" || key === "mouth" ? 38 : quick;
      this.pose[key] += (goal[key] - this.pose[key]) * (1 - Math.exp(-dt * rate));
    }

    // Rolling up: tumble with the wheel, and come out the right way up.
    const roll = this.rolling;
    if (rolls) {
      roll.angle += roll.speed * dt;
      roll.speed *= Math.exp(-dt * 3);
    } else {
      roll.angle += turnTo(roll.angle, 0) * (1 - Math.exp(-dt * 14));
      roll.speed = 0;
    }

    const wants = speed > 25 && !rolls ? 1 : 0;
    this.stride += (wants - this.stride) * (1 - Math.exp(-dt * 12));
    this.gallop += ((speed > RUNS_FROM ? 1 : 0) - this.gallop) * (1 - Math.exp(-dt * 8));
    const cycle = SIZE * (STRIDE.walking + this.gallop * (STRIDE.running - STRIDE.walking));
    this.phase += Math.min(speed / cycle, 4.2) * dt * Math.PI * 2;
  }

  /** Taps the letter, checks that you are watching, and does it anyway. */
  private toy(goal: Pose, { since, side, creeps }: Prank) {
    if (since === null) {
      if (creeps) Object.assign(goal, { wide: 1, headPitch: 0 });
      return;
    }
    const t = this.time - since;
    const at = TAPS.findIndex((tap) => t > tap - 0.42 && t < tap + 0.28);
    if (at >= 0) {
      const [x, z] = side > 0 ? (["leftX", "leftZ"] as const) : (["rightX", "rightZ"] as const);
      const isDown = t > TAPS[at] - 0.07;
      goal[x] = isDown ? 0.4 : 0.31;
      goal[z] = isDown ? 0.27 : at === TAPS.length - 1 ? 0.62 : 0.45;
    }
    goal.wide = 1;
    const gaze = this.gaze()!;
    if (gaze === "you") {
      goal.headYaw = clamp(turnTo(this.heading, Math.PI / 2 + side * 0.12), -1.15, 1.15);
      // The slow blink of a clear conscience.
      if (t > 5.75 && t < 6.1) goal.eyes = 0;
      return;
    }
    // Never quite in profile, or there would be no face to see.
    goal.headYaw = turnTo(this.heading, Math.PI / 2 + side * 0.85);
    goal.headPitch = gaze === "floor" ? -0.4 : -0.1;
  }

  /** What it looks at during a prank. */
  private gaze(): "letter" | "you" | "floor" | null {
    if (!this.prank || this.prank.since === null) return null;
    const t = this.time - this.prank.since;
    if ((t > 1.1 && t < 1.7) || (t > 2.45 && t < 3.4) || t > 4.95) return "you";
    return t > TAPS[2] + 0.1 ? "floor" : "letter";
  }

  private think(dt: number) {
    const spun = this.act?.name === "spin" && this.time - this.act.since > 0.8 || this.dizzy;
    const purrs = this.act?.name === "purr";
    this.nextParticle -= dt;
    if (this.nextParticle <= 0 && (spun || purrs || this.asleep)) {
      this.nextParticle = this.asleep ? 1.5 : 0.28;
      this.spawn(spun ? "star" : purrs ? "heart" : "z");
    }
    for (const particle of this.particles) particle.age += dt;
    this.particles = this.particles.filter((particle) => particle.age < particle.life);
    if (this.bubble && this.time > this.bubble.until) this.bubble = null;
  }

  private spawn(kind: Particle["kind"], delay = 0) {
    const [x, y] = kind === "z" ? [-14, -34] : [(Math.random() - 0.5) * 46, -46 - Math.random() * 14];
    this.particles.push({ kind, x, y, age: -delay, life: kind === "z" ? 2.6 : 1.2, drift: (Math.random() - 0.5) * 14 });
  }

  private throwHearts(count: number) {
    for (let i = 0; i < count; i++) this.spawn("heart", i * 0.09);
  }

  // ---- where it may be ---------------------------------------------------

  private corner() {
    return this.inside(this.options.width - 62, this.options.height - 60);
  }

  private inside(x: number, y: number) {
    const { width, height } = this.options;
    return { x: clamp(x, 34, Math.max(34, width - 34)), y: clamp(y, 76, Math.max(76, height - 10)) };
  }

  // ---- how it looks right now --------------------------------------------

  figure(): Figure {
    const pose = { ...this.pose };
    const { stride, gallop, phase, time } = this;
    const since = this.act ? time - this.act.since : 0;

    if (this.act?.name === "jump") pose.lift += Math.sin(clamp(since / LASTS.jump, 0, 1) * Math.PI) * 0.3;
    if (this.act?.name === "leftPaw") pose.leftZ += Math.sin(since * 26) * 0.07;
    if (this.act?.name === "rightPaw") pose.rightZ += Math.sin(since * 26) * 0.07;
    if (this.act?.name === "purr") pose.hipZ += Math.sin(time * 90) * 0.004;
    if (this.selecting && stride < 0.5) pose.hipX += Math.sin(time * 16) * 0.012;

    if (this.act?.name === "land") {
      const squash = Math.exp(-since * 8) * Math.cos(since * 22) * 0.24;
      for (const part of ["hipZ", "chestZ", "headZ"] as const) pose[part] *= 1 - squash;
      pose.hipR *= 1 + squash * 0.5;
    }

    pose.lift += this.height;
    pose.hipZ -= this.stretch.by * 0.12;
    pose.backZ -= this.stretch.by * 0.17;
    pose.leftZ -= this.stretch.by * 0.05;
    pose.rightZ -= this.stretch.by * 0.05;
    pose.hipR *= 1 - this.stretch.by * 0.1;

    pose.pitch += this.rolling.angle;
    pose.chestZ += Math.sin(time * 2.1) * 0.006;
    pose.headZ += Math.sin(time * 2.1 - 0.5) * 0.008;
    if (this.dancing && stride < 0.2 && !this.asleep) pose.headZ += Math.abs(Math.sin(time * 5.2)) * 0.022;

    // Running: it pushes off with its hind legs, flies stretched out, lands in front and gathers itself.
    const running = stride * gallop;
    const reach = Math.sin(phase) * running;
    const flight = Math.sin(phase) ** 2 * 0.06 * running;
    const rock = -Math.cos(phase) * 0.09 * running;
    pose.lift += flight;
    pose.pitch += rock;
    pose.headPitch += rock * 0.8;
    pose.hipX -= reach * 0.03;
    pose.chestX += reach * 0.03;
    pose.headX += reach * 0.03;
    pose.hipZ += Math.max(0, -reach) * 0.03;
    pose.tailUp += Math.sin(phase - 0.9) * 0.16 * running;
    pose.headZ += Math.sin(phase * 2) * 0.012 * stride * (1 - gallop);
    this.typing.place(pose);

    const { flail } = this;
    const steps = flail > 0.02 ? [0, 2.4, 3.4, 0.9].map((offset) => [Math.sin(time * 19 + offset) * 0.055 * flail, Math.cos(time * 19 + offset) * 0.05 * flail] as const)
      : stride < 0.01 ? NO_STEPS : FEET.map(({ x, walks, runs }) => {
      const at = phase + walks;
      const [forward, up] = bounding(phase / (Math.PI * 2) + runs);
      const onward = Math.sin(at) * 0.09 * stride * (1 - gallop) + forward * running;
      // Its feet are where the ground is, however the body rocks.
      const level = (x + onward) * Math.sin(rock) - flight;
      return [onward, Math.max(0, Math.cos(at)) * 0.075 * stride * (1 - gallop) + up * running + level] as const;
    });

    const gaze = this.gaze();
    const side = this.prank?.side ?? 1;
    const pointer =
      gaze === "you" ? { x: this.x, y: this.y - 45 }
      : gaze ? { x: this.x - side * 90, y: this.y + (gaze === "floor" ? 60 : -20) }
      : this.pointer && !this.inCorner ? this.pointer : { x: this.x - 200, y: this.y - 120 };
    const atKeys = this.typing.watchesKeys && !gaze;
    const lively = this.asleep ? 0.05 : this.dancing ? 0.5 : 0.28;
    return {
      pose,
      heading: this.heading,
      sway: Math.sin(time * (this.dancing ? 5.2 : 2.3)) * lively,
      steps,
      lookX: atKeys ? this.typing.lookX : clamp((pointer.x - this.x) / 90, -1, 1),
      lookY: atKeys ? 0.75 : clamp((pointer.y - this.y + 45) / 90, -1, 1),
      swing: this.options.calm ? 0 : this.swing.angle,
      keyboard: this.typing.keyboard,
    };
  }

  /** Whether anything changes quickly enough to need every frame. */
  get lively() {
    return this.moving || !!this.act || !!this.hand || !!this.prank || this.height > 0 || this.stride > 0.02 || this.time < this.rolling.until + 0.4 || this.typing.lively || this.time - this.restingSince < 0.8;
  }
}
