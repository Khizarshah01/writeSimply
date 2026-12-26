import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryBackend } from "./memory-backend";
import { difference, parseRecording, type Sitting } from "./recorder";
import { DocumentSession } from "./session";

const apply = (text: string, { at, removed, added }: { at: number; removed: number; added: string }) => text.slice(0, at) + added + text.slice(at + removed);
/** Half an emoji: with the u flag, whole ones don't match. */
const HALF = /[\ud800-\udfff]/u;
const ending = ({ text, splices }: Sitting) => splices.reduce((now, [, at, removed, added]) => apply(now, { at, removed, added }), text);

describe("what changed", () => {
  it("finds the place", () => {
    expect(difference("The sea", "The grey sea")).toEqual({ at: 4, removed: 0, added: "grey " });
    expect(difference("aaa", "aa")).toEqual({ at: 2, removed: 1, added: "" });
    expect(difference("same", "same")).toBeNull();
  });

  it("never cuts an emoji in half", () => {
    // These two begin, and the next two end, with the same half.
    for (const [a, b] of [["x😀y", "x😁y"], ["😀", "🐀"], ["a😀", "a"], ["", "😀😀"]]) {
      const change = difference(a, b)!;
      expect(apply(a, change)).toBe(b);
      expect(change.added).not.toMatch(HALF);
      expect(a.slice(change.at, change.at + change.removed)).not.toMatch(HALF);
    }
  });
});

describe("remembering how a note is written", () => {
  let backend: MemoryBackend;
  let on: boolean;
  let session: DocumentSession;
  const type = async (text: string, wait = 400) => {
    session.edit(session.getState().note.key, () => ({ text, content: "{}" }));
    await vi.advanceTimersByTimeAsync(wait);
  };
  const recording = async (name = "untitled") => parseRecording(await backend.loadReplay(name));

  beforeEach(() => {
    vi.useFakeTimers();
    backend = new MemoryBackend();
    on = true;
    session = new DocumentSession({
      backend,
      storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      style: { font: "serif", fontSize: 20 },
      theme: () => "light",
      autoSave: () => true,
      remember: () => on,
      onError: (message) => expect.fail(message),
      onNotice: () => {},
    });
  });
  afterEach(() => vi.useRealTimers());

  it("does nothing unless asked", async () => {
    on = false;
    await type("Hello", 5000);
    expect((await backend.list()).length).toBe(1);
    const [{ path }] = await backend.list();
    expect(await backend.loadReplay(path)).toBeNull();
  });

  it("keeps every change, from the first letter, once the note has a name", async () => {
    for (const text of ["T", "The", "The sae", "The s", "The sea"]) await type(text);
    await vi.advanceTimersByTimeAsync(3000);
    const [{ path }] = await backend.list();
    const [sitting, ...others] = await recording(path);
    expect(others).toEqual([]);
    expect(sitting.text).toBe("");
    expect(sitting.splices).toHaveLength(5);
    expect(sitting.splices[3].slice(1)).toEqual([5, 2, ""]);
    expect(ending(sitting)).toBe("The sea");
  });

  it("follows a new name, and starts a new sitting when the note is opened again", async () => {
    await type("One", 5000);
    const [{ path }] = await backend.list();
    await session.rename(path, "Sea");
    await type("One two", 5000);
    await session.create();
    await session.open("Sea");
    await type("One two three", 5000);
    const sittings = await recording("Sea");
    expect(sittings.map((sitting) => [sitting.text, ending(sitting)])).toEqual([["", "One two"], ["One two", "One two three"]]);
  });

  it("leaves out what was written while it was off", async () => {
    await type("Seen", 5000);
    on = false;
    await type("Seen, secret", 5000);
    on = true;
    await type("Seen", 5000);
    await type("Seen again", 5000);
    const [{ path }] = await backend.list();
    expect(await backend.loadReplay(path)).not.toContain("secret");
    expect(ending((await recording(path)).at(-1)!)).toBe("Seen again");
  });

  it("never stands in the way of saving", async () => {
    backend.appendReplay = () => Promise.reject("the disk is full");
    await type("Still safe", 5000);
    const [{ path }] = await backend.list();
    expect((await backend.load(path)).text).toBe("Still safe");
    expect(session.getState().status).toBe("saved");
  });

  it("passes over damaged lines", () => {
    expect(parseRecording('{"text":"a","at":5}\n[10,1,0,"b"]\n[10,2,0,"c\n[1,-2,0,"x"]\n[1,2,0,"d"]\n')).toEqual([
      { text: "a", at: 5, splices: [[10, 1, 0, "b"], [1, 2, 0, "d"]] },
    ]);
    expect(parseRecording(null)).toEqual([]);
  });
});
