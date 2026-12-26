/**
 * A letter the cat knocks off the page. Only for show: the real one stays in
 * the text and turns invisible for a while, and what tumbles is a copy of it.
 */

const GRAVITY = 2300;
/** Above the bottom of the window, on top of the status bar. */
const SHELF = 44;
/** Seconds it lies there after you are back, so you can see what happened. */
const CAUGHT = 0.45;
const HOP = 0.6;

/** Moves the copy. Positions are from the middle of its place in the line, in pixels. */
export class Tumble {
  x = 0;
  y = 0;
  angle = 0;
  /** Back in its place. */
  isHome = false;
  hasFallen = false;
  private vx = 0;
  private vy = 0;
  private spin = 0;
  /** Each tap leaves it hanging a little more crooked. */
  private lean = 0;
  private resting = false;
  private hop: { since: number; x: number; y: number; angle: number } | null = null;

  /** `floor` is how far below its place the floor is; `onBounce` hears how hard it lands, up to 1. */
  constructor(private width: number, private height: number, readonly floor: number, private onBounce?: (force: number) => void) {}

  tap(way: number) {
    this.spin += way * 6;
    this.lean += way * 0.11;
  }

  push(way: number) {
    this.hasFallen = true;
    [this.vx, this.vy, this.spin] = [way * 85, -190, way * 7];
  }

  goHome() {
    if (this.hop || !this.hasFallen) return;
    // Unwinds the short way.
    const angle = Math.atan2(Math.sin(this.angle), Math.cos(this.angle));
    this.hop = { since: -CAUGHT, x: this.x, y: this.y, angle };
  }

  /** How far it still is above the floor. */
  get above() {
    // Lying down it is lower than on its edge.
    const reach = (Math.abs(Math.cos(this.angle)) * this.height + Math.abs(Math.sin(this.angle)) * this.width) / 2;
    return this.floor - reach - this.y;
  }

  get isMoving() {
    return !this.resting || !!this.hop;
  }

  update(dt: number) {
    if (this.hop) return this.fly(this.hop, dt);
    if (this.resting) return;
    for (let left = dt; left > 0; left -= 1 / 240) {
      const step = Math.min(left, 1 / 240);
      if (this.hasFallen) this.fall(step);
      else {
        this.spin += (-260 * (this.angle - this.lean) - 9 * this.spin) * step;
        this.angle += this.spin * step;
      }
    }
  }

  private fall(dt: number) {
    this.vy += GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.spin * dt;
    if (this.above > 0) return;
    this.y += this.above;
    if (this.vy > 110) {
      this.onBounce?.(Math.min(1, this.vy / 1400));
      this.vy *= -0.38;
      this.vx *= 0.75;
      this.spin *= -0.55;
      return;
    }
    this.vy = 0;
    this.vx *= Math.exp(-dt * 9);
    // Settles on its nearest side.
    const flat = Math.round(this.angle / (Math.PI / 2)) * (Math.PI / 2);
    this.spin = 0;
    this.angle += (flat - this.angle) * (1 - Math.exp(-dt * 16));
    this.resting = Math.abs(this.vx) < 1 && Math.abs(flat - this.angle) < 0.01;
  }

  private fly(from: NonNullable<Tumble["hop"]>, dt: number) {
    from.since += dt;
    const t = Math.min(1, Math.max(0, from.since / HOP));
    const left = (1 - t) ** 3;
    this.x = from.x * left;
    this.y = from.y * left - Math.sin(t * Math.PI) * 26;
    this.angle = from.angle * left;
    this.isHome = t === 1;
  }
}

/** Letters that stand by themselves. In other scripts they join up or stack. */
const STANDS_ALONE =
  /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Nd}]$/u;

/** Where the last letter of a text is, if only punctuation follows it; otherwise -1. */
export function lastLetter(text: string): number {
  for (let i = text.length - 1; i >= Math.max(0, text.length - 5); i--) {
    if (STANDS_ALONE.test(text[i])) return i;
    if (/[\p{L}\p{M}\p{Cs}]/u.test(text[i])) return -1;
  }
  return -1;
}

const NAME = "loose";

export class LooseLetter {
  /** Its place on screen. */
  readonly box: DOMRect;
  readonly tumble: Tumble;
  private copy: HTMLElement | null = null;
  private shadow: HTMLElement | null = null;
  private readonly letter: string;

  private constructor(private range: Range, onBounce: (force: number) => void) {
    this.box = range.getBoundingClientRect();
    this.letter = range.toString();
    const size = parseFloat(getComputedStyle(range.startContainer.parentElement!).fontSize);
    const { bottom, height } = this.box;
    this.tumble = new Tumble(this.box.width, size * 0.6, innerHeight - SHELF - (bottom - height / 2), onBounce);
  }

  /** The end of what is being written, or of the last line in sight. */
  static find(root: HTMLElement, onBounce: (force: number) => void): LooseLetter | null {
    if (!("highlights" in CSS)) return null;
    const texts: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    const { focusNode } = getSelection() ?? {};
    const block = [...root.children].find((child) => focusNode && child.contains(focusNode));
    const near = texts.filter((text) => block?.contains(text)).reverse();
    for (const text of [...near, ...texts.reverse()]) {
      const at = lastLetter(text.data);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(text, at);
      range.setEnd(text, at + 1);
      const { top, bottom, left, right, width } = range.getBoundingClientRect();
      if (width && top > 70 && bottom < innerHeight - SHELF - 50 && left > 0 && right < innerWidth) return new LooseLetter(range, onBounce);
    }
    return null;
  }

  /** Swaps the letter for its copy. */
  private loosen() {
    const { fontFamily, fontSize, fontWeight, fontStyle, color } = getComputedStyle(this.range.startContainer.parentElement!);
    const copy = document.createElement("span");
    copy.textContent = this.letter;
    copy.ariaHidden = "true";
    copy.className = "loose-letter no-print";
    Object.assign(copy.style, { fontFamily, fontSize, fontWeight, fontStyle, color });
    const shadow = document.createElement("span");
    shadow.className = "loose-shadow no-print";
    Object.assign(shadow.style, { fontSize, left: `${this.box.left + this.box.width / 2}px`, top: `${this.box.top + this.box.height / 2}px` });
    document.body.append(shadow, copy);
    this.shadow = shadow;
    const own = document.createRange();
    own.selectNodeContents(copy);
    const box = own.getBoundingClientRect();
    copy.style.left = `${this.box.left + (this.box.width - box.width) / 2}px`;
    copy.style.top = `${this.box.top + (this.box.height - box.height) / 2}px`;
    this.copy = copy;
    const gap = new Highlight(this.range);
    gap.priority = 1;
    CSS.highlights.set(NAME, gap);
  }

  tap(way: number) {
    if (!this.copy) this.loosen();
    this.tumble.tap(way);
  }

  push(way: number) {
    if (!this.copy) this.loosen();
    this.tumble.push(way);
  }

  /** False once it is back in its place, or when that place is gone. */
  update(dt: number): boolean {
    if (!this.copy || !this.shadow) return true;
    this.tumble.update(dt);
    const { x, y, angle, above, floor, hasFallen, isHome } = this.tumble;
    const near = hasFallen ? Math.max(0, 1 - above / 150) : 0;
    this.shadow.style.transform = `translate(${x}px, ${floor}px) translate(-50%, -100%) scale(${1.5 - 0.5 * near})`;
    this.shadow.style.opacity = `${near ** 2}`;
    this.copy.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad)`;
    return !isHome && this.range.startContainer.isConnected && this.range.toString() === this.letter;
  }

  remove() {
    if (!this.copy) return;
    this.copy.remove();
    this.shadow?.remove();
    this.copy = this.shadow = null;
    CSS.highlights.delete(NAME);
  }
}
