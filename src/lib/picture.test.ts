import { describe, expect, it } from "vitest";
import { breakLines, layOut, type Measure } from "./picture";

/** Every character half as wide as it is high. */
const measure: Measure = (text) => text.length / 2;

describe("breaking lines", () => {
  it("breaks between words and keeps your own line breaks", () => {
    expect(breakLines("one two three\nfour", 4, measure)).toEqual(["one two", "three", "four"]);
  });

  it("breaks Japanese anywhere, but never before a full stop", () => {
    expect(breakLines("猫が机に座る。", 3, measure)).toEqual(["猫が机に座", "る。"]);
  });

  it("breaks a word only when it is wider than the line", () => {
    expect(breakLines("incomprehensible", 4, measure)).toEqual(["incompre", "hensible"]);
  });

  it("loses nothing", () => {
    const text = "It was a bright cold day in April, and the clocks were striking thirteen.";
    for (const width of [3, 5, 9, 14, 40]) expect(breakLines(text, width, measure).join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });
});

describe("laying out", () => {
  it("makes a short sentence large and a long one smaller", () => {
    const short = layOut("Hello there.", 1200, 500, measure);
    const long = layOut("Hello there, how are you? ".repeat(12), 1200, 500, measure);
    expect(short).toEqual({ size: 140, lines: ["Hello there."] });
    expect(long.size).toBeLessThan(short.size);
    expect(long.lines.length * long.size * 1.38).toBeLessThanOrEqual(500);
  });

  it("leaves no lonely word at the end", () => {
    const { lines } = layOut("The quiet sea went on arriving until the morning came", 1200, 500, measure);
    const lengths = lines.map((line) => line.length);
    expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.55);
  });

  it("shows the beginning of what is far too long", () => {
    const { size, lines } = layOut("Again and again. ".repeat(300), 1200, 500, measure);
    expect(size).toBe(40);
    expect(lines.length * size * 1.38).toBeLessThanOrEqual(500);
    expect(lines.at(-1)).toMatch(/\w…$/);
  });
});
