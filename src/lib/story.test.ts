import { describe, expect, it } from "vitest";
import type { Sitting, Splice } from "./recorder";
import { Reel, tell, type Story } from "./story";

const sitting = (text: string, ...splices: Splice[]): Sitting => ({ text, at: 0, splices });
const last = (story: Story) => new Reel(story).at(Infinity).text;
/** Everything that can be seen while it plays. */
const watch = (story: Story, step = 1 / 60) => {
  const reel = new Reel(story);
  return Array.from({ length: Math.ceil(reel.seconds / step) + 2 }, (_, i) => reel.at(i * step));
};

/** "The angry sea", then "angry" is thought better of. */
const sea = [sitting("", [0, 0, 0, "The angry sea"], [5000, 4, 5, ""], [300, 4, 0, "quiet"])];

describe("telling", () => {
  it("shows what was deleted only when asked", () => {
    const seen = (deleted: boolean) => watch(tell(sea, "The quiet sea", deleted)).map(({ text }) => text).join("|");
    expect(seen(true)).toContain("The angry sea");
    expect(seen(false)).not.toContain("The a");
    expect(seen(false)).not.toContain("ang");
    expect(seen(false)).toContain("The  sea");
    for (const deleted of [true, false]) expect(last(tell(sea, "The quiet sea", deleted))).toBe("The quiet sea");
  });

  it("hides deleted words that were there from the start, too", () => {
    const story = tell([sitting("My secret plan", [0, 3, 7, ""], [0, 7, 0, "!"])], "My plan!", false);
    expect(story.opening).toBe("My plan");
    expect(JSON.stringify(story)).not.toContain("secret");
  });

  it("ends with the text as it is now, whatever is missing", () => {
    const sittings = [sitting("", [0, 0, 0, "One"]), sitting("One and two", [0, 11, 0, "."]), sitting("", [0, 99, 5, "x"])];
    for (const deleted of [true, false]) expect(last(tell(sittings, "Something else", deleted))).toBe("Something else");
    expect(last(tell([], "Only this", true))).toBe("Only this");
  });

  it("survives any recording", () => {
    let seed = 5;
    const next = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let round = 0; round < 40; round++) {
      let text = "a😀b";
      const splices: Splice[] = [];
      for (let i = 0; i < 30; i++) {
        const at = next(text.length + 1);
        const removed = next(Math.min(4, text.length - at + 1));
        const added = "xyz ".repeat(next(3));
        text = text.slice(0, at) + added + text.slice(at + removed);
        splices.push([next(4000), at, removed, added]);
      }
      for (const deleted of [true, false]) expect(last(tell([sitting("a😀b", ...splices)], text, deleted))).toBe(text);
    }
  });
});

describe("pacing", () => {
  const typed = (letters: number): Story => ({ opening: "", beats: Array.from({ length: letters }, (_, at) => ({ at, removed: 0, added: "a", wait: 200 })) });

  it("keeps a short note at a natural pace and a long one short", () => {
    expect(new Reel(typed(100)).seconds).toBeCloseTo(4.2);
    expect(new Reel(typed(5000)).seconds).toBeLessThan(17);
    expect(new Reel(typed(60_000)).seconds).toBeLessThan(21);
  });

  it("starts and ends slowly, and never goes backwards", () => {
    const lengths = watch(typed(5000)).map(({ text }) => text.length);
    expect(lengths.every((length, i) => !i || length >= lengths[i - 1])).toBe(true);
    expect(lengths[60]).toBeLessThan(40);
    expect(5000 - lengths[lengths.length - 62]).toBeLessThan(40);
    expect(lengths.at(-1)).toBe(5000);
  });

  it("hesitates where you did", () => {
    const story: Story = { opening: "", beats: [{ at: 0, removed: 0, added: "Once", wait: 0 }, { at: 4, removed: 0, added: " more", wait: 60_000 }] };
    const pause = watch(story).filter(({ text, busy }) => text === "Once" && !busy).length / 60;
    expect(pause).toBeGreaterThan(0.8);
    expect(pause).toBeLessThan(1.3);
    expect(watch(story).at(-1)!.clock).toBe(60_000);
  });

  it("can go back", () => {
    const reel = new Reel(tell(sea, "The quiet sea", true));
    const early = reel.at(0.3);
    reel.at(Infinity);
    expect(reel.at(0.3)).toEqual(early);
  });

  it("never shows half an emoji", () => {
    for (const { text } of watch({ opening: "", beats: [{ at: 0, removed: 0, added: "😀😁😂", wait: 0 }, { at: 0, removed: 6, added: "", wait: 0 }] }, 1 / 240)) {
      expect(text).not.toMatch(/[\ud800-\udfff]/u);
    }
  });
});
