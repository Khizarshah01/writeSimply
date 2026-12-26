import { describe, expect, it } from "vitest";
import { Cat } from "./cat";
import { KEYS_TOP, KEY_COUNT, keyFor, keyPlace } from "./keyboard";

const newCat = (calm = false) => new Cat({ door: { x: 500, y: 300 }, width: 1000, height: 700, calm });

function run(cat: Cat, seconds: number, each?: () => void) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    cat.update(1 / 60);
    each?.();
  }
}

/** Types one key after another, six a second. */
function write(cat: Cat, text: string) {
  for (const typed of text) {
    cat.type(typed);
    run(cat, 1 / 6);
  }
}

/** A cat in its corner, with its keyboard out. */
function writer() {
  const cat = newCat();
  write(cat, "once upon a time ");
  run(cat, 1);
  write(cat, "and");
  return cat;
}

describe("the keys", () => {
  it("lie about where yours are", () => {
    const across = (typed: string) => -keyPlace(keyFor(typed)).y;
    for (const row of ["qtp", "agl", "zb/", "150"]) {
      expect(across(row[0])).toBeLessThan(across(row[1]));
      expect(across(row[1])).toBeLessThan(across(row[2]));
    }
    expect(keyFor("A")).toBe(keyFor("a"));
    expect(keyFor("\n")).toBe(keyFor("Enter"));
  });

  it("exist for everything one can type", () => {
    for (const typed of ["", " ", "é", "ß", "न", "字", "😺", "~", "Enter", "Backspace"]) {
      expect(keyFor(typed)).toBeGreaterThanOrEqual(0);
      expect(keyFor(typed)).toBeLessThan(KEY_COUNT);
    }
  });
});

describe("typing along", () => {
  it("gets the keyboard out in its corner, not on the way there", () => {
    const cat = newCat();
    run(cat, 1);
    expect(cat.figure().keyboard).toBeUndefined();
    write(cat, "abc");
    expect(cat.figure().keyboard).toBeUndefined();
    write(cat, "defghijklmnop");
    expect(cat.figure().keyboard!.size).toBeCloseTo(1, 1);
  });

  it("presses the key you press, with a paw on it", () => {
    const cat = writer();
    for (const typed of ["a", "p", "Enter", " "]) {
      const key = keyFor(typed);
      cat.type(typed);
      run(cat, 0.06);
      const { pose, keyboard } = cat.figure();
      expect(keyboard!.down[key]).toBeGreaterThan(0.8);
      expect(keyboard!.glow[key]).toBeGreaterThan(0.8);
      const at = keyPlace(key);
      const paws = [[pose.leftX, pose.leftY, pose.leftZ], [pose.rightX, pose.rightY, pose.rightZ]];
      const nearest = Math.min(...paws.map(([x, y, z]) => Math.hypot(x - at.x, y - at.y, z - KEYS_TOP)));
      expect(nearest).toBeLessThan(0.07);
      run(cat, 0.6);
      expect(cat.figure().keyboard!.down[key]).toBeLessThan(0.05);
    }
  });

  it("never crosses its arms, however fast you write", () => {
    const cat = writer();
    for (const typed of "qpqpalalzmzmthethethe quick brown fox") {
      cat.type(typed);
      run(cat, 0.04, () => {
        const { leftY, rightY } = cat.figure().pose;
        expect(leftY).toBeLessThan(0);
        expect(rightY).toBeGreaterThan(0);
      });
    }
  });

  it("takes turns for a key in the middle", () => {
    const cat = writer();
    const leftIsUp = [0, 0].map(() => {
      cat.type(" ");
      run(cat, 0.07);
      const { leftZ, rightZ } = cat.figure().pose;
      run(cat, 0.1);
      return leftZ > rightZ;
    });
    expect(leftIsUp[0]).not.toBe(leftIsUp[1]);
  });

  it("looks at the keys, then up at your words", () => {
    const cat = writer();
    const down = cat.figure();
    run(cat, 2);
    const up = cat.figure();
    expect(up.keyboard).toBeDefined();
    expect(up.pose.headPitch).toBeGreaterThan(down.pose.headPitch + 0.15);
    expect(up.lookY).toBeLessThan(down.lookY);
  });
});

describe("putting it away", () => {
  it("does so for a nap, and gets it out again", () => {
    const cat = writer();
    run(cat, 11);
    expect(cat.figure().keyboard).toBeUndefined();
    write(cat, "more words");
    expect(cat.figure().keyboard).toBeDefined();
  });

  it("does so for the pointer", () => {
    const cat = writer();
    cat.move(300, 300);
    run(cat, 0.4);
    expect(cat.figure().keyboard).toBeUndefined();
  });

  it("does so when picked up", () => {
    const cat = writer();
    cat.move(cat.x, cat.y - 26);
    expect(cat.grab(cat.x, cat.y - 26)).toBe(true);
    run(cat, 0.4);
    expect(cat.figure().keyboard).toBeUndefined();
  });

  it("does so for a letter to steal", () => {
    const cat = new Cat({ door: { x: 500, y: 300 }, width: 1000, height: 700, findPrey: () => ({ left: 400, top: 100, width: 12, height: 30 }) });
    write(cat, "once upon a time");
    expect(cat.figure().keyboard).toBeDefined();
    expect(cat.dare()).toBe(true);
    run(cat, 0.4);
    expect(cat.figure().keyboard).toBeUndefined();
  });

  it("does not bounce for people who want less motion", () => {
    const cat = newCat(true);
    const sizes = new Set<number>();
    for (const typed of "once upon a time") {
      cat.type(typed);
      run(cat, 0.15, () => sizes.add(cat.figure().keyboard?.size ?? 0));
    }
    expect([...sizes].sort()).toEqual([0, 1]);
  });

  it("lets the cat rest once nothing moves", () => {
    const cat = writer();
    expect(cat.lively).toBe(true);
    run(cat, 4);
    expect(cat.figure().keyboard).toBeDefined();
    expect(cat.lively).toBe(false);
  });
});
