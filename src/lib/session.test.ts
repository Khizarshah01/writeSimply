import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WritingFile } from "./backend";
import { textToContent } from "./document";
import { MemoryBackend } from "./memory-backend";
import { DocumentSession, tidyName, type KeyValueStore } from "./session";

class FakeStorage implements KeyValueStore {
  items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  removeItem = (key: string) => void this.items.delete(key);
  setItem = (key: string, value: string) => void this.items.set(key, value);
}

let backend: MemoryBackend;
let storage: FakeStorage;
let errors: string[];
let notices: string[];
let autoSave: boolean;

const newSession = () =>
  new DocumentSession({
    backend,
    storage,
    style: { font: "serif", fontSize: 20 },
    theme: () => "light",
    autoSave: () => autoSave,
    onError: (message) => errors.push(message),
    onNotice: (message) => notices.push(message),
  });

const type = (session: DocumentSession, text: string, content = textToContent(text)) =>
  session.edit(session.getState().note.key, () => ({ text, content }));

const file = (name: string, text: string): WritingFile => ({
  name,
  text,
  content: textToContent(text),
  font: "serif",
  font_size: 20,
  theme: "light",
});

const put = (name: string, text: string) =>
  backend.save(file(name, text), { checkpoint: false, overwrite: true });

const textOnDisk = async (name: string) => (await backend.load(name)).text;

beforeEach(() => {
  vi.useFakeTimers();
  backend = new MemoryBackend();
  storage = new FakeStorage();
  errors = [];
  notices = [];
  autoSave = false;
});
afterEach(() => vi.useRealTimers());

describe("saving", () => {
  it("keeps formatting", async () => {
    const session = newSession();
    type(session, "bold words", '{"formatted":true}');
    await session.save();
    expect((await backend.load("untitled")).content).toBe('{"formatted":true}');
    expect(session.getState()).toMatchObject({ status: "saved", note: { name: "untitled" } });
  });

  it("autosaves a second after typing stops, once", async () => {
    autoSave = true;
    const save = vi.spyOn(backend, "save");
    const session = newSession();
    type(session, "a");
    await vi.advanceTimersByTimeAsync(900);
    type(session, "ab");
    await vi.advanceTimersByTimeAsync(900);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(save).toHaveBeenCalledTimes(1);
    expect(await textOnDisk("untitled")).toBe("ab");
  });

  it("stays unsaved when typing continues during a save", async () => {
    const session = newSession();
    type(session, "one");
    const original = backend.save.bind(backend);
    vi.spyOn(backend, "save").mockImplementationOnce(async (...args) => {
      const saved = await original(...args);
      type(session, "one two");
      return saved;
    });
    await session.save();
    expect(await textOnDisk("untitled")).toBe("one");
    expect(session.getState().status).toBe("unsaved");
    await session.save();
    expect(await textOnDisk("untitled")).toBe("one two");
  });

  it("never writes an empty untitled note", async () => {
    const session = newSession();
    type(session, "x");
    type(session, "");
    await session.save();
    expect(await backend.list()).toEqual([]);
  });

  it("picks a free name for an untitled note", async () => {
    await put("untitled", "taken");
    const session = newSession();
    type(session, "mine");
    await session.save();
    expect(session.getState().note.name).toBe("untitled(1)");
    expect(await textOnDisk("untitled")).toBe("taken");
  });

  it("reports a failure, keeps a draft, and recovers", async () => {
    const session = newSession();
    type(session, "precious");
    vi.spyOn(backend, "save").mockRejectedValueOnce("disk full");
    expect(await session.save()).toBe(false);
    expect(session.getState().status).toBe("error");
    expect(errors).toEqual(["Couldn't save: disk full"]);
    expect(await backend.loadDraft()).toContain("precious");
    expect(await session.save()).toBe(true);
    expect(await textOnDisk("untitled")).toBe("precious");
  });
});

describe("moving between notes", () => {
  it.each([true, false])("New keeps unsaved writing (autosave %s)", async (on) => {
    autoSave = on;
    const session = newSession();
    type(session, "do not lose me");
    await session.create();
    expect(await textOnDisk("untitled")).toBe("do not lose me");
    expect(session.getState().note).toMatchObject({ name: null, text: "" });
  });

  it("opening another note saves this one, even within the autosave delay", async () => {
    autoSave = true;
    await put("a", "a");
    await put("b", "b");
    const session = newSession();
    await session.open("a");
    type(session, "a, changed");
    await session.open("b");
    expect(await textOnDisk("a")).toBe("a, changed");
    expect(await textOnDisk("b")).toBe("b");
    expect(session.getState()).toMatchObject({ status: "saved", note: { name: "b", text: "b" } });
  });

  it("gives each note a fresh editor and ignores late edits from the old one", async () => {
    await put("a", "a");
    await put("b", "b");
    const session = newSession();
    await session.open("a");
    const old = session.getState().note.key;
    await session.open("b");
    session.edit(old, () => ({ text: "a", content: "a" }));
    expect(session.getState().status).toBe("saved");
    await session.save({ checkpoint: true });
    expect(await textOnDisk("b")).toBe("b");
  });

  it("saves typing that happens while the next note loads", async () => {
    await put("a", "a");
    await put("b", "b");
    const session = newSession();
    await session.open("a");
    type(session, "first");
    const original = backend.save.bind(backend);
    vi.spyOn(backend, "save").mockImplementationOnce(async (...args) => {
      const saved = await original(...args);
      type(session, "first and last");
      return saved;
    });
    await session.open("b");
    expect(await textOnDisk("a")).toBe("first and last");
  });

  it("stays put when the note can't be saved", async () => {
    await put("b", "b");
    const session = newSession();
    type(session, "stuck");
    vi.spyOn(backend, "save").mockRejectedValue("disk full");
    expect(await session.open("b")).toBe(false);
    expect(await session.create()).toBe(false);
    expect(session.getState().note.name).toBe(null);
    expect(session.isDirty).toBe(true);
  });
});

describe("starting again", () => {
  it("restores unsaved work after a crash", async () => {
    await put("a", "saved");
    const session = newSession();
    await session.open("a");
    type(session, "saved, plus more");
    await vi.advanceTimersByTimeAsync(300);

    const next = newSession();
    await next.start();
    expect(next.getState()).toMatchObject({
      status: "unsaved",
      note: { name: "a", text: "saved, plus more" },
    });
    await next.save();
    expect(await textOnDisk("a")).toBe("saved, plus more");
    expect(await backend.loadDraft()).toBeNull();
  });

  it("reopens the last note", async () => {
    await put("a", "hello");
    const session = newSession();
    await session.open("a");
    const next = newSession();
    await next.start();
    expect(next.getState()).toMatchObject({ status: "saved", note: { name: "a", text: "hello" } });
  });

  it("brings over text left in the first release", async () => {
    storage.setItem("editorContent", "one\n\ntwo");
    const session = newSession();
    await session.start();
    expect(session.getState()).toMatchObject({ status: "unsaved", note: { name: null, text: "one\n\ntwo" } });
    expect(await backend.loadDraft()).toContain("two");
    expect(storage.getItem("editorContent")).toBeNull();
  });

  it("holds on to first-release text until there is a copy of it", async () => {
    storage.setItem("editorContent", "one");
    vi.spyOn(backend, "saveDraft").mockRejectedValue("disk full");
    await newSession().start();
    expect(storage.getItem("editorContent")).toBe("one");
  });

  it("recognises first-release text that was already saved", async () => {
    await put("trip", "one\n\ntwo");
    storage.setItem("editorContent", "one\n\ntwo");
    const session = newSession();
    await session.start();
    expect(session.getState()).toMatchObject({ status: "saved", note: { name: "trip" } });
  });

  it("falls back to saving when there is no room for a draft", async () => {
    const session = newSession();
    vi.spyOn(backend, "saveDraft").mockRejectedValue("no room");
    type(session, "a very long novel");
    await vi.advanceTimersByTimeAsync(300);
    expect(await textOnDisk("untitled")).toBe("a very long novel");
  });
});

describe("closing the window", () => {
  it("saves at once with autosave on", async () => {
    autoSave = true;
    const session = newSession();
    type(session, "last words");
    await session.close();
    expect(await textOnDisk("untitled")).toBe("last words");
    expect(await backend.loadDraft()).toBeNull();
  });

  it("has a draft on disk before it finishes with autosave off", async () => {
    const session = newSession();
    type(session, "last words");
    await session.close();
    expect(await backend.list()).toEqual([]);
    expect(await backend.loadDraft()).toContain("last words");
  });

  it("does not let a slow draft come back after the save", async () => {
    const session = newSession();
    const original = backend.saveDraft.bind(backend);
    vi.spyOn(backend, "saveDraft").mockImplementationOnce(async (json) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return original(json);
    });
    type(session, "text");
    void session.keepDraft();
    await session.save();
    await vi.advanceTimersByTimeAsync(600);
    expect(await backend.loadDraft()).toBeNull();
  });
});

describe("organising", () => {
  it("renames the file instead of leaving a copy", async () => {
    await put("draft", "text");
    const session = newSession();
    await session.open("draft");
    expect(await session.rename("draft", " book / final ")).toBe(true);
    expect((await backend.list()).filter((e) => !e.is_folder).map((e) => e.path)).toEqual(["book/final"]);
    type(session, "text!");
    await session.save();
    expect(await textOnDisk("book/final")).toBe("text!");
  });

  it("refuses a name that is taken", async () => {
    await put("a", "a");
    await put("b", "b");
    const session = newSession();
    await session.open("a");
    expect(await session.rename("a", "b")).toBe(false);
    type(session, "new");
    await session.create();
    type(session, "unsaved");
    expect(await session.rename(null, "b")).toBe(false);
    expect(await textOnDisk("b")).toBe("b");
    expect(errors).toHaveLength(2);
  });

  it("follows its folder", async () => {
    await put("old/a", "a");
    const session = newSession();
    await session.open("old/a");
    await session.rename("old", "new", true);
    expect(session.getState().note.name).toBe("new/a");
  });

  it("trashes the latest text of the open note", async () => {
    await put("a", "old");
    const session = newSession();
    await session.open("a");
    type(session, "latest");
    const trashed = await session.remove("a");
    expect(session.getState().note).toMatchObject({ name: null, text: "" });
    await backend.restore(trashed!.id);
    expect(await textOnDisk("a")).toBe("latest");
  });

  it("restoring a version keeps the text it replaced", async () => {
    await put("a", "first");
    const session = newSession();
    await session.open("a");
    type(session, "second");
    await session.replace({ text: "first", content: textToContent("first") });
    expect(await textOnDisk("a")).toBe("first");
    const versions = await backend.versions("a");
    const texts = await Promise.all(versions.map(async (v) => (await backend.loadVersion("a", v.id)).text));
    expect(texts).toContain("second");
  });
});

it("tidies names typed as paths", () => {
  expect(tidyName(" ideas /  My note / ")).toBe("ideas/My note");
  expect(tidyName(" / ")).toBe("");
});

describe("when things go wrong", () => {
  const typeSteadily = async (session: DocumentSession, seconds: number) => {
    let text = "";
    for (let i = 0; i < seconds * 5; i++) {
      type(session, (text += "word "));
      await vi.advanceTimersByTimeAsync(200);
    }
    return text;
  };

  it("keeps a draft of someone who never pauses", async () => {
    const session = newSession();
    const text = await typeSteadily(session, 20);
    const draft = JSON.parse((await backend.loadDraft())!);
    expect(draft.text.length).toBeGreaterThan(text.length - 60);
  });

  it("autosaves someone who never pauses", async () => {
    autoSave = true;
    const session = newSession();
    const text = await typeSteadily(session, 30);
    expect((await textOnDisk("untitled")).length).toBeGreaterThan(text.length - 300);
  });

  it("reports a failing disk once, keeps trying, and recovers by itself", async () => {
    autoSave = true;
    const session = newSession();
    const save = vi.spyOn(backend, "save").mockRejectedValue("disk full");
    for (const text of ["a", "ab", "abc", "abcd"]) {
      type(session, text);
      await vi.advanceTimersByTimeAsync(1500);
    }
    expect(errors).toHaveLength(1);
    expect(session.getState().status).toBe("error");
    save.mockRestore();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await textOnDisk("untitled")).toBe("abcd");
    expect(session.getState().status).toBe("saved");
  });

  it("does not let the window close while the writing is nowhere on disk", async () => {
    const session = newSession();
    type(session, "precious");
    vi.spyOn(backend, "save").mockRejectedValue("disk full");
    const draft = vi.spyOn(backend, "saveDraft").mockRejectedValue("disk full");
    expect(await session.close()).toBe(false);
    draft.mockRestore();
    expect(await session.close()).toBe(true);
    expect(JSON.parse((await backend.loadDraft())!).text).toBe("precious");
  });

  it("keeps what another window or computer wrote as a version, and says so", async () => {
    await put("a", "one");
    const session = newSession();
    await session.open("a");
    await put("a", "written elsewhere");
    type(session, "written here");
    await session.save();
    type(session, "written here, too");
    await session.save();
    const versions = await Promise.all((await backend.versions("a")).map((v) => backend.loadVersion("a", v.id)));
    expect(versions.map((v) => v.text)).toContain("written elsewhere");
    expect(await textOnDisk("a")).toBe("written here, too");
    expect(notices).toHaveLength(1);
  });
});

describe("bringing things in", () => {
  it("imports under a free name and saves at once", async () => {
    await put("Trip", "old");
    const session = newSession();
    expect(await session.import("Trip", { text: "new", content: textToContent("new") })).toBe("Trip 2");
    expect(await textOnDisk("Trip")).toBe("old");
    expect(await textOnDisk("Trip 2")).toBe("new");
    expect(session.getState()).toMatchObject({ status: "saved", note: { name: "Trip 2" } });
  });

  it("creates an empty note by name and opens it, saving the one before", async () => {
    const session = newSession();
    type(session, "unsaved");
    expect(await session.createNamed("ideas/New")).toBe(true);
    expect(await textOnDisk("untitled")).toBe("unsaved");
    expect(session.getState().note).toMatchObject({ name: "ideas/New", text: "" });
    expect(await session.createNamed("ideas/New")).toBe(false);
  });
});
