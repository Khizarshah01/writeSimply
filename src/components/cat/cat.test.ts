import { beforeEach, describe, expect, it } from "vitest";
import { Cat, type Sound } from "./cat";
import { POSES, SIZE, STAND } from "./rig";

const [width, height] = [1000, 700];
let sounds: Sound[];

const newCat = (door: { x: number; y: number } | null = { x: 500, y: 300 }, calm = false) =>
  new Cat({ door, width, height, calm, onSound: (sound) => sounds.push(sound) });

function run(cat: Cat, seconds: number, each?: (step: number) => void) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    each?.(i);
    cat.update(1 / 60);
  }
}

/** From the pointer to the middle of the cat. */
const distance = (cat: Cat, x: number, y: number) => Math.hypot(cat.x - x, cat.y - 26 - y);
const isInCorner = (cat: Cat) => cat.x > width - 80 && cat.y > height - 80;

beforeEach(() => void (sounds = []));

describe("running", () => {
  /** Runs home from the far corner, straight after a click. */
  const runsHome = (each: (cat: Cat, speed: number) => void) => {
    const cat = newCat({ x: 100, y: 100 });
    run(cat, 2);
    cat.press("left");
    cat.release();
    let [x, y] = [cat.x, cat.y];
    run(cat, 3, (i) => {
      if (i < 5) cat.type();
      each(cat, Math.hypot(cat.x - x, cat.y - y) * 60);
      [x, y] = [cat.x, cat.y];
    });
    expect(isInCorner(cat)).toBe(true);
  };

  it("does not wave while it runs", () => {
    let highest = 0;
    let frames = 0;
    runsHome((cat, speed) => {
      if (speed < 350) return;
      frames++;
      const { pose } = cat.figure();
      highest = Math.max(highest, pose.leftZ, pose.rightZ);
    });
    expect(frames).toBeGreaterThan(30);
    expect(highest).toBeLessThan(0.12);
  });

  it("keeps its feet on the ground without sliding, and leaves it in between", () => {
    const places = [STAND.leftX, STAND.rightX, STAND.backX, STAND.backX];
    let before: { x: number; moved: number; down: number }[] = [];
    let [slid, planted, flying] = [0, 0, 0];
    runsHome((cat, speed) => {
      const { pose, steps, heading } = cat.figure();
      const along = cat.x * Math.cos(heading) + cat.y * Math.sin(heading);
      const feet = steps.map(([forward, up], i) => {
        const x = places[i] + forward;
        const height = up - x * Math.sin(pose.pitch) + pose.lift;
        if (speed > 400) expect(height).toBeGreaterThan(-0.02);
        const at = along + x * SIZE;
        return { x: at, moved: Math.abs(at - (before[i]?.x ?? at)), down: height < 0.004 ? (before[i]?.down ?? 0) + 1 : 0 };
      });
      if (speed > 415 && before.length) {
        feet.forEach((foot, i) => {
          // Not the frames in which it touches down or takes off.
          if (foot.down < 4) return;
          planted++;
          slid = Math.max(slid, before[i].moved);
        });
        if (feet.every((foot) => !foot.down)) flying++;
      }
      before = feet;
    });
    expect(planted).toBeGreaterThan(8);
    expect(flying).toBeGreaterThan(5);
    // In a frame the cat itself moves 7 pixels.
    expect(slid).toBeLessThan(0.5);
  });
});

describe("following", () => {
  it("comes to the pointer but never covers it", () => {
    const cat = newCat();
    for (const [x, y] of [[100, 500], [900, 120], [480, 350], [30, 30], [990, 690]]) {
      cat.move(x, y);
      run(cat, 2);
      expect(distance(cat, x, y)).toBeGreaterThan(40);
      expect(distance(cat, x, y)).toBeLessThan(95);
    }
  });

  it("steps aside when the pointer moves onto it", () => {
    const cat = newCat();
    cat.move(300, 300);
    run(cat, 2);
    const [x, y] = [cat.x, cat.y - 26];
    cat.move(x, y);
    run(cat, 0.6);
    expect(cat.covers(x, y)).toBe(true);
    run(cat, 1.4);
    expect(distance(cat, x, y)).toBeGreaterThan(40);
  });

  it("stays inside the window, also when that shrinks", () => {
    const cat = newCat();
    cat.move(999, 699);
    run(cat, 2);
    cat.resize(600, 420);
    run(cat, 1);
    expect(cat.x).toBeLessThanOrEqual(600);
    expect(cat.y).toBeLessThanOrEqual(420);
  });

  it("settles instead of fidgeting", () => {
    const cat = newCat();
    cat.move(300, 300);
    run(cat, 2.5);
    const [x, y] = [cat.x, cat.y];
    run(cat, 1);
    expect(Math.hypot(cat.x - x, cat.y - y)).toBeLessThan(0.5);
    expect(cat.lively).toBe(false);
  });
});

describe("keeping out of the way", () => {
  it("goes to the corner when you type and stays while you do", () => {
    const cat = newCat();
    cat.move(300, 300);
    run(cat, 1);
    run(cat, 5, (i) => i % 10 === 0 && cat.type());
    expect(isInCorner(cat)).toBe(true);
    expect(cat.asleep).toBe(false);
  });

  it("does not come back for a nudge, but does for the pointer", () => {
    const cat = newCat();
    cat.move(300, 300);
    run(cat, 4, (i) => i % 10 === 0 && cat.type());
    cat.move(301, 301);
    run(cat, 1);
    expect(isInCorner(cat)).toBe(true);
    cat.move(400, 350);
    run(cat, 3);
    expect(distance(cat, 400, 350)).toBeLessThan(95);
  });

  it("naps in the corner when nothing happens, and wakes with a stretch", () => {
    const cat = newCat();
    cat.move(300, 300);
    run(cat, 20);
    expect(isInCorner(cat)).toBe(true);
    expect(cat.asleep).toBe(true);
    expect(cat.figure().pose.eyes).toBeLessThan(0.1);
    cat.type();
    run(cat, 0.6);
    expect(cat.asleep).toBe(false);
    expect(cat.figure().pose.leftX).toBeGreaterThan(POSES.sleep.leftX + 0.1);
  });

  it("is asleep in the corner when the app opens", () => {
    const cat = newCat(null);
    run(cat, 0.1);
    expect(cat.figure().pose.headZ).toBeCloseTo(POSES.sleep.headZ, 1);
    run(cat, 1);
    expect(cat.asleep).toBe(true);
    expect(isInCorner(cat)).toBe(true);
    expect(sounds).toEqual([]);
  });
});

describe("being picked up", () => {
  const pickUp = (calm = false) => {
    const cat = newCat({ x: 500, y: 300 }, calm);
    cat.move(500, 300);
    run(cat, 2);
    sounds = [];
    const [x, y] = [cat.x, cat.y - 30];
    cat.move(x, y);
    expect(cat.grab(x, y)).toBe(true);
    return { cat, x, y };
  };

  it("can only be grabbed where it is", () => {
    const cat = newCat();
    run(cat, 2);
    expect(cat.grab(cat.x + 60, cat.y - 30)).toBe(false);
    expect(cat.held).toBe(false);
  });

  it("hangs right below the hand, wherever that goes", () => {
    const { cat, x, y } = pickUp();
    expect(sounds).toEqual(["meow"]);
    run(cat, 1);
    for (const [dx, dy] of [[0, 0], [250, -120], [-300, 200]]) {
      cat.move(x + dx, y + dy);
      run(cat, 0.1);
      expect(cat.x).toBeCloseTo(x + dx, -1);
      expect(cat.y).toBeGreaterThan(y + dy + 60);
    }
    expect(cat.height).toBeCloseTo(0.25, 1);
  });

  it("swings after a sudden move and comes to rest", () => {
    const { cat, x, y } = pickUp();
    run(cat, 1);
    let widest = 0;
    run(cat, 0.6, (i) => {
      cat.move(x + Math.min(i, 12) * 20, y);
      widest = Math.max(widest, Math.abs(cat.figure().swing!));
    });
    expect(widest).toBeGreaterThan(0.25);
    run(cat, 4);
    expect(Math.abs(cat.figure().swing!)).toBeLessThan(0.03);
  });

  it("does not wriggle free, or run off when you type or scroll", () => {
    const { cat, x } = pickUp();
    run(cat, 12, (i) => i % 30 === 0 && (cat.type(), cat.scroll(80)));
    expect(cat.held).toBe(true);
    expect(cat.x).toBeCloseTo(x, -1);
  });

  it("purrs when held still", () => {
    const { cat } = pickUp();
    run(cat, 2);
    expect(sounds).toEqual(["meow", "purr"]);
    expect(cat.figure().pose.smile).toBeGreaterThan(0.9);
  });

  it("lands on its feet where it is let go", () => {
    const { cat } = pickUp();
    run(cat, 1);
    const [x, y] = [cat.x, cat.y];
    cat.release();
    run(cat, 0.6);
    expect(cat.height).toBe(0);
    expect(Math.hypot(cat.x - x, cat.y - y)).toBeLessThan(5);
    run(cat, 3);
    expect(cat.figure().pose.lift).toBeCloseTo(0, 2);
    expect(cat.figure().pose.pinch).toBeCloseTo(0, 2);
    expect(cat.lively).toBe(false);
  });

  it("climbs back in when dropped over the edge", () => {
    const { cat } = pickUp();
    cat.move(990, 695);
    run(cat, 0.5);
    cat.release();
    const [x, y] = [cat.x, cat.y];
    cat.update(1 / 60);
    expect(Math.hypot(cat.x - x, cat.y - y)).toBeLessThan(25);
    run(cat, 1.5);
    expect(cat.x).toBeLessThanOrEqual(width);
    expect(cat.y).toBeLessThanOrEqual(height);
  });

  it("gets dizzy when whirled around, and lands on its side", () => {
    const { cat, x, y } = pickUp();
    run(cat, 1.2, (i) => cat.move(x + (Math.floor(i / 7) % 2 ? 200 : -200), y));
    expect(cat.particles.some((p) => p.kind === "star")).toBe(true);
    cat.release();
    run(cat, 0.6);
    expect(cat.figure().pose.roll).toBeGreaterThan(0.5);
    run(cat, 3);
    expect(Math.abs(cat.figure().pose.roll)).toBeLessThan(0.05);
  });

  it("does not swing for people who want less motion", () => {
    const { cat, x, y } = pickUp(true);
    run(cat, 0.6, (i) => cat.move(x + Math.min(i, 12) * -20, y));
    expect(cat.figure().swing).toBe(0);
    cat.release();
    run(cat, 5);
    expect(isInCorner(cat)).toBe(true);
  });
});

describe("knocking a letter off", () => {
  const prey = { left: 400, top: 300, width: 10, height: 30 };
  const playful = (options: { prey?: typeof prey | null; calm?: boolean } = {}) => {
    const paws: [way: number, falls: boolean][] = [];
    const looked = { times: 0 };
    const cat = new Cat({
      door: { x: 500, y: 300 },
      width,
      height,
      calm: options.calm,
      onSound: (sound) => sounds.push(sound),
      findPrey: () => (looked.times++, options.prey === undefined ? prey : options.prey),
      onPaw: (way, falls) => paws.push([way, falls]),
    });
    cat.playful = true;
    return { cat, paws, looked };
  };
  const write = (cat: Cat) => run(cat, 1, (i) => i % 6 === 0 && cat.type());

  it("happens once you stop writing: two taps, then it falls", () => {
    const { cat, paws } = playful();
    write(cat);
    run(cat, 19);
    expect(cat.pranking).toBe(false);
    run(cat, 13);
    expect(paws).toEqual([[-1, false], [-1, false], [-1, true]]);
    expect(cat.x).toBeGreaterThan(prey.left + prey.width + 15);
    run(cat, 10, () => {
      if (!isInCorner(cat)) expect(cat.particles).toEqual([]);
    });
    expect(cat.pranking).toBe(false);
    expect(isInCorner(cat)).toBe(true);
    // Nobody may be at the computer, so it is quiet about it.
    expect(sounds).toEqual(["meow"]);
  });

  it("does not happen again and again, nor when nothing was written", () => {
    const { cat, paws, looked } = playful();
    run(cat, 60);
    expect(looked.times).toBe(0);
    write(cat);
    run(cat, 60);
    write(cat);
    run(cat, 60);
    expect(paws).toHaveLength(3);
    write(cat);
    run(cat, 60);
    write(cat);
    run(cat, 60);
    expect(paws).toHaveLength(6);
  });

  it.each<[string, (cat: Cat) => void]>([
    ["typing", (cat) => cat.type()],
    ["pointing", (cat) => cat.move(700, 500)],
    ["scrolling", (cat) => cat.scroll(40)],
    ["resizing", (cat) => cat.resize(900, 600)],
  ])("is called off by %s", (_, interrupt) => {
    const { cat, paws } = playful();
    write(cat);
    run(cat, 23);
    expect(cat.pranking).toBe(true);
    interrupt(cat);
    expect(cat.pranking).toBe(false);
    run(cat, 15);
    expect(paws.filter(([, falls]) => falls)).toEqual([]);
  });

  it("sits on the left when there is no room on the right", () => {
    const { cat, paws } = playful({ prey: { ...prey, left: 960 } });
    expect(cat.dare()).toBe(true);
    run(cat, 14);
    expect(paws).toEqual([[1, false], [1, false], [1, true]]);
  });

  it("goes on when dared, even if the pointer moves", () => {
    const { cat, paws } = playful();
    expect(cat.dare()).toBe(true);
    run(cat, 14, (i) => i % 30 === 0 && cat.move(500 + i, 400));
    expect(paws).toHaveLength(3);
  });

  it("refuses a dare when there is no letter, or for people who want less motion", () => {
    expect(playful({ prey: null }).cat.dare()).toBe(false);
    expect(playful({ calm: true }).cat.dare()).toBe(false);
  });

  it("stays put when it may not", () => {
    const { cat, looked } = playful();
    cat.playful = false;
    write(cat);
    run(cat, 60);
    expect(looked.times).toBe(0);
  });
});

describe("moods", () => {
  const shake = (cat: Cat, size: number, every: number) => {
    let x = 500;
    run(cat, 1.2, (i) => {
      const way = Math.floor(i / every) % 2 ? -1 : 1;
      cat.move((x += (way * size) / every), 300);
    });
  };

  it("purrs when shaken gently", () => {
    const cat = newCat();
    run(cat, 1);
    shake(cat, 60, 7);
    expect(sounds).toContain("purr");
    expect(cat.particles.some((p) => p.kind === "heart")).toBe(true);
  });

  it("gets dizzy when shaken hard, then recovers", () => {
    const cat = newCat();
    run(cat, 1);
    shake(cat, 400, 7);
    run(cat, 0.9);
    expect(cat.figure().pose.roll).toBeGreaterThan(0.5);
    expect(sounds).not.toContain("purr");
    run(cat, 3);
    expect(Math.abs(cat.figure().pose.roll)).toBeLessThan(0.05);
  });

  it("does not take ordinary pointing for shaking", () => {
    const cat = newCat();
    run(cat, 1);
    run(cat, 6, (i) => cat.move(500 + 300 * Math.sin(i / 40), 300 + 100 * Math.cos(i / 25)));
    expect(sounds).toEqual(["meow"]);
  });

  it("rolls up while scrolling and ends upright", () => {
    const cat = newCat();
    cat.move(400, 300);
    run(cat, 1);
    run(cat, 0.5, () => cat.scroll(30));
    expect(Math.abs(cat.figure().pose.pitch)).toBeGreaterThan(0.3);
    run(cat, 1.5);
    expect(Math.sin(cat.figure().pose.pitch)).toBeCloseTo(0, 1);
    expect(Math.cos(cat.figure().pose.pitch)).toBeGreaterThan(0.99);
  });

  it("does not meow over itself", () => {
    const cat = newCat();
    for (let i = 0; i < 5; i++) cat.react("larger");
    expect(sounds).toEqual(["meow"]);
  });

  it("keeps to its corner for people who want less motion", () => {
    const cat = newCat({ x: 200, y: 200 }, true);
    cat.move(300, 300);
    cat.scroll(100);
    run(cat, 2);
    expect(isInCorner(cat)).toBe(true);
    expect(cat.figure().pose.pitch).toBeCloseTo(0, 1);
  });
});
