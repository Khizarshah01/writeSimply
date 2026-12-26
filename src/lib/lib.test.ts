import { describe, expect, it } from "vitest";
import { fontFamily, fontId } from "./appearance";
import type { Entry } from "./backend";
import { diffWords } from "./diff";
import { matchScore, rank } from "./fuzzy";
import { addWords, countWords, dayKey, daysBefore, parseLog, readingTime, streak, summarize } from "./stats";
import { buildTree, filterTree, type TreeItem } from "./tree";
import { getNextUntitledName } from "../utils";

describe("counting words", () => {
  it.each([
    ["", 0],
    ["  \n ", 0],
    ["Don't split well-known words.", 4],
    ["— dashes — are not words —", 4],
    ["Ünïcödé, наконец!", 2],
    ["3.14 is pi", 4],
  ])("%j is %i", (text, words) => expect(countWords(text)).toBe(words));

  it("handles languages without spaces", () => {
    expect(countWords("私は東京に住んでいます")).toBeGreaterThan(3);
  });

  it("describes reading time", () => {
    expect([10, 230, 2300, 23000].map(readingTime)).toEqual(["under a minute", "1 min", "10 min", "1 h 40 min"]);
  });
});

describe("writing days", () => {
  const today = new Date(2026, 2, 1, 9);
  const log = (...words: number[]) =>
    Object.fromEntries(words.map((n, daysAgo) => [dayKey(daysBefore(today, daysAgo)), n]));

  it("counts a streak across a month boundary", () => expect(streak(log(5, 5, 5, 0, 5), today)).toBe(3));
  it("keeps yesterday's streak until today is over", () => expect(streak(log(0, 5, 5), today)).toBe(2));
  it("is zero without recent writing", () => expect(streak(log(0, 0, 5), today)).toBe(0));

  it("subtracts cuts but never goes below zero", () => {
    let days = addWords({}, today, 100);
    days = addWords(days, today, -30);
    expect(days[dayKey(today)]).toBe(70);
    expect(addWords(days, today, -500)[dayKey(today)]).toBe(0);
  });

  it("summarizes", () => {
    expect(summarize(log(10, 0, 40))).toEqual({ total: 50, activeDays: 2, best: { day: "2026-02-27", words: 40 } });
    expect(summarize({}).best).toBeNull();
  });

  it("ignores damaged data", () => {
    expect(parseLog("oops")).toEqual({});
    expect(parseLog(null)).toEqual({});
    expect(parseLog('{"days":{"2026-01-01":5,"x":1,"2026-01-02":"7"}}')).toEqual({ "2026-01-01": 5 });
  });
});

describe("comparing versions", () => {
  it("finds the words that changed", () => {
    expect(diffWords("The quick brown fox.\nSame line.", "The slow brown fox!\nSame line.")).toEqual([
      { type: "same", text: "The " },
      { type: "removed", text: "quick" },
      { type: "added", text: "slow" },
      { type: "same", text: " brown fox" },
      { type: "removed", text: "." },
      { type: "added", text: "!" },
      { type: "same", text: "\nSame line." },
    ]);
  });

  it("always accounts for both texts exactly", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const text = () => Array.from({ length: random(40) }, () => ["a", "b", "c d", ".", "\n", "\n\n"][random(6)]).join(" ");
    for (let i = 0; i < 500; i++) {
      const [before, after] = [text(), text()];
      const changes = diffWords(before, after);
      const side = (skip: string) => changes.filter((c) => c.type !== skip).map((c) => c.text).join("");
      expect(side("added")).toBe(before);
      expect(side("removed")).toBe(after);
    }
  });

  it("stays quick on long, unrelated texts", () => {
    const words = (prefix: string) => Array.from({ length: 30000 }, (_, i) => prefix + i).join(" ");
    const started = performance.now();
    const changes = diffWords(words("a"), words("b"));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(changes.map((c) => c.type)).toContain("removed");
  });
});

describe("palette search", () => {
  it("prefers whole words, then initials, and rejects coincidences", () => {
    const commands = ["Toggle focus mode", "New note", "Export as Markdown", "Find in note"];
    expect(rank("focus", commands, String)[0]).toBe("Toggle focus mode");
    expect(rank("nn", commands, String)[0]).toBe("New note");
    expect(rank("note", commands, String)).toEqual(["New note", "Find in note"]);
    expect(rank("zebra", commands, String)).toEqual([]);
    expect(rank("", commands, String)).toEqual(commands);
    expect(matchScore("tie", "The quick brown fox jumped over it all twice")).toBe(0);
  });
});

describe("folder tree", () => {
  const entry = (path: string, is_folder = false): Entry => ({ path, is_folder, modified: 0 });
  const names = (items: TreeItem[]): unknown[] => items.map((i) => (i.isFolder ? [i.name, names(i.children)] : i.name));

  it("nests, sorts naturally and keeps empty folders", () => {
    const tree = buildTree(["note 10", "note 2", "b/z/deep", "b/a"].map((p) => entry(p)).concat(entry("empty", true), entry("b", true)));
    expect(names(tree)).toEqual([["b", [["z", ["deep"]], "a"]], ["empty", []], "note 2", "note 10"]);
    expect(names(filterTree(tree, "DEEP"))).toEqual([["b", [["z", ["deep"]]]]]);
    expect(names(filterTree(tree, "b"))).toEqual([["b", [["z", ["deep"]], "a"]]]);
  });
});

it("understands fonts saved by the first release", () => {
  expect(["serif", "Serif", "Monospace"].map(fontId)).toEqual(["serif", "serif", "mono"]);
  expect(fontFamily("Courier New")).toBe('"Courier New", serif');
  expect(fontFamily('x"; color: red')).toBe('"x; color: red", serif');
});

it("names untitled notes", () => {
  expect(getNextUntitledName([])).toBe("untitled");
  expect(getNextUntitledName(["untitled", "untitled(1)", "untitled(3)"])).toBe("untitled(2)");
});
