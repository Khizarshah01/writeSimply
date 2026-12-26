import { describe, expect, it } from "vitest";
import { Tumble, lastLetter } from "./letter";

const run = (letter: Tumble, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) letter.update(1 / 60);
};

describe("a loose letter", () => {
  it("only wobbles when tapped", () => {
    const letter = new Tumble(10, 12, 400);
    letter.tap(-1);
    run(letter, 0.1);
    expect(Math.abs(letter.angle)).toBeGreaterThan(0.1);
    run(letter, 2);
    expect(letter.angle).toBeCloseTo(-0.11, 2);
    expect([letter.x, letter.y, letter.hasFallen]).toEqual([0, 0, false]);
  });

  it("falls, bounces ever more softly, and lies flat on the floor", () => {
    const landings: number[] = [];
    const letter = new Tumble(10, 14, 400, (force) => landings.push(force));
    letter.push(-1);
    run(letter, 4);
    expect(landings.length).toBeGreaterThan(1);
    expect(landings).toEqual([...landings].sort((a, b) => b - a));
    expect(letter.isMoving).toBe(false);
    expect(letter.y).toBeGreaterThan(392);
    expect(letter.y).toBeLessThan(396);
    expect(Math.abs(Math.sin(letter.angle * 2))).toBeLessThan(0.05);
    expect(letter.x).toBeLessThan(0);
  });

  it("knows how far the floor is, for its shadow", () => {
    const letter = new Tumble(10, 14, 400);
    expect(letter.above).toBeCloseTo(393);
    letter.push(1);
    let lowest = Infinity;
    for (let i = 0; i < 240; i++) {
      letter.update(1 / 60);
      lowest = Math.min(lowest, letter.above);
    }
    expect(lowest).toBeGreaterThan(-0.5);
    expect(Math.abs(letter.above)).toBeLessThan(0.5);
  });

  it("goes back to exactly where it was, even from mid-air", () => {
    for (const fallen of [0.2, 4]) {
      const letter = new Tumble(10, 14, 400);
      letter.push(1);
      run(letter, fallen);
      letter.goHome();
      run(letter, 1.5);
      expect(letter.isHome).toBe(true);
      expect(Math.hypot(letter.x, letter.y, letter.angle)).toBeCloseTo(0, 5);
    }
  });
});

describe("which letter", () => {
  it.each([
    ["The end", 6],
    ["The end.", 6],
    ["the end?”) ", 6],
    ["Der Spaß", 7],
    ["конец.", 4],
    ["終わり。", 2],
    ["Chapter 12", 9],
  ])("takes the last one of %j", (text, at) => expect(lastLetter(text)).toBe(at));

  it.each(["", "   ", "End ————————", "النهاية", "समाप्त", "cafe\u0301", "bye 👋"])("leaves %j alone", (text) => expect(lastLetter(text)).toBe(-1));
});
