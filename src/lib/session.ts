import type { Backend, Trashed, WritingFile } from "./backend";
import { EMPTY_CONTENT, textToContent, usableContent } from "./document";
import { getNextUntitledName } from "../utils";
import { Recorder } from "./recorder";
import { Soon } from "./soon";

export interface Style {
  font: string;
  fontSize: number;
}

/** What the editor holds right now. Reading either is costly, so it is done on demand. */
export interface Writing {
  readonly content: string;
  readonly text: string;
}

export interface OpenNote extends Style {
  /** Changes whenever the editor has to start over with `content`. */
  key: number;
  /** Null until a new note is first saved or named. */
  name: string | null;
  content: string;
  text: string;
}

export type SaveStatus = "saved" | "unsaved" | "error";

export interface SessionState {
  note: OpenNote;
  status: SaveStatus;
}

/** Unsaved work, kept on disk but outside the notes so it survives a crash. */
export interface Draft extends Writing, Style {
  name: string | null;
  onDisk: boolean;
  savedAt?: number;
}

/** The part of `localStorage` the session needs. */
export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface Options {
  backend: Backend;
  storage: KeyValueStore;
  style: Style;
  theme: () => string;
  autoSave: () => boolean;
  /** Whether to remember how notes are written. */
  remember?: () => boolean;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}

const LAST_NOTE_KEY = "lastNote";
/** Where writeSimply 0.1 kept the text being written. */
const LEGACY_TEXT_KEY = "editorContent";

/** After a pause of this long; and for someone who never pauses, at least this often. */
const DRAFT = { wait: 250, limit: 2000 };
const AUTOSAVE = { wait: 1000, limit: 10_000 };
const RETRY_DELAY = 8000;

/**
 * Owns the note being written and everything that can happen to it.
 *
 * The rule it exists to keep: no action may discard writing. Leaving a note
 * saves it first, and if that fails you stay where you are.
 */
export class DocumentSession {
  private state: SessionState;
  private listeners = new Set<() => void>();
  private read: () => Writing;
  private onDisk = false;
  /** When the note on disk was saved, as far as we know. */
  private savedAt: number | undefined;
  private revision = 0;
  private savedRevision = 0;
  private draftSoon = new Soon(() => void this.keepDraft(), DRAFT.wait, DRAFT.limit);
  private saveSoon = new Soon(() => void this.save(), AUTOSAVE.wait, AUTOSAVE.limit);
  private retry: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  /** Drafts have a queue of their own, so a slow save never holds one up. */
  private drafts: Promise<unknown> = Promise.resolve();
  private hasDraft = false;
  private recorder: Recorder;

  constructor(private options: Options) {
    this.state = { note: this.blankNote(options.style), status: "saved" };
    this.read = () => this.state.note;
    this.recorder = new Recorder(options.remember ?? (() => false));
    this.recorder.open("");
  }

  // ---- for React ---------------------------------------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getState = () => this.state;

  private update(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  // ---- writing -----------------------------------------------------------

  get isDirty() {
    return this.revision !== this.savedRevision;
  }

  /** The editor changed. `key` guards against a late call from a closed note. */
  edit(key: number, read: () => Writing) {
    if (key !== this.state.note.key) return;
    this.read = read;
    this.recorder.edited(() => read().text);
    this.touch();
  }

  setStyle(style: Partial<Style>) {
    this.update({ note: { ...this.state.note, ...style } });
    if (this.onDisk || this.isDirty) this.touch();
  }

  private touch() {
    this.revision++;
    // Trouble with saving stays in sight until a save succeeds.
    if (this.state.status === "saved") this.update({ status: "unsaved" });
    this.draftSoon.ask();
    this.scheduleSave();
  }

  /** Call when autosave is switched on, too. */
  scheduleSave() {
    if (this.options.autoSave() && this.isDirty) this.saveSoon.ask();
    else this.saveSoon.cancel();
  }

  /** Writes unsaved work to the draft at once. */
  async keepDraft(): Promise<void> {
    this.draftSoon.cancel();
    // Without a draft to fall back on, unsaved work goes into the note itself.
    if (this.isDirty && !(await this.storeDraft())) void this.save();
  }

  /** Resolves to false if the draft could not be written. */
  private storeDraft(): Promise<boolean> {
    const { name, font, fontSize } = this.state.note;
    const draft: Draft = { ...pick(this.read()), name, font, fontSize, onDisk: this.onDisk, savedAt: this.savedAt };
    this.hasDraft = true;
    return this.writeDraft(JSON.stringify(draft));
  }

  private clearDraft() {
    if (!this.hasDraft) return;
    this.hasDraft = false;
    void this.writeDraft(null);
  }

  private writeDraft(json: string | null): Promise<boolean> {
    const written = this.drafts.then(() =>
      this.options.backend.saveDraft(json).then(
        () => true,
        () => false,
      ),
    );
    this.drafts = written;
    return written;
  }

  // ---- saving ------------------------------------------------------------

  /** Resolves to false if the note could not be saved. */
  save({ checkpoint = false } = {}): Promise<boolean> {
    return this.enqueue(() => this.write(checkpoint));
  }

  private async write(checkpoint: boolean): Promise<boolean> {
    this.saveSoon.cancel();
    clearTimeout(this.retry);
    if (!this.isDirty && !checkpoint) return true;
    const { backend, storage, autoSave, onError, onNotice } = this.options;
    try {
      let { name } = this.state.note;
      if (name === null) {
        if (!this.read().text.trim()) {
          this.settle(this.revision);
          return true;
        }
        const notes = await backend.list();
        name = getNextUntitledName(notes.filter((n) => !n.is_folder).map((n) => n.path));
      }
      const revision = this.revision;
      const file = this.asFile(name, this.read());
      this.recorder.look(file.text);
      const { saved_at, conflict } = await backend.save(
        { ...file, saved_at: this.savedAt },
        { checkpoint, overwrite: this.onDisk },
      );
      this.onDisk = true;
      this.savedAt = saved_at;
      if (conflict) onNotice(`"${name}" was changed somewhere else, too. That text is kept under Earlier versions.`);
      if (name !== this.state.note.name) this.update({ note: { ...this.state.note, name } });
      storage.setItem(LAST_NOTE_KEY, name);
      await this.keepRecording(name);
      this.settle(revision);
      return true;
    } catch (error) {
      // Autosave says it once, then keeps trying quietly.
      if (checkpoint || this.state.status !== "error") onError(`Couldn't save: ${message(error)}`);
      this.update({ status: "error" });
      void this.storeDraft();
      if (autoSave()) this.retry = setTimeout(() => void this.save(), RETRY_DELAY);
      return false;
    }
  }

  /** Only for show, so it never gets in the way of saving. */
  private async keepRecording(name: string) {
    const lines = this.recorder.take();
    if (lines) await this.options.backend.appendReplay(name, lines).catch(() => this.recorder.lost());
  }

  /** How the open note was written, up to this moment. */
  recording(): Promise<string> {
    return this.enqueue(async () => {
      this.recorder.look(this.read().text);
      const { name } = this.state.note;
      const kept = name !== null && this.onDisk ? await this.options.backend.loadReplay(name) : null;
      return (kept ?? "") + this.recorder.waiting;
    });
  }

  /** Deletes that for good. The note itself stays. */
  forgetRecording(): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        const { name } = this.state.note;
        if (name !== null && this.onDisk) await this.options.backend.forgetReplay(name);
        this.recorder.open(this.read().text);
        return true;
      } catch (error) {
        this.options.onError(`Couldn't delete the recording: ${message(error)}`);
        return false;
      }
    });
  }

  /** Marks everything up to `revision` as saved. Typing may have continued. */
  private settle(revision: number) {
    this.savedRevision = revision;
    if (this.isDirty) {
      this.update({ status: "unsaved" });
      this.scheduleSave();
    } else {
      this.draftSoon.cancel();
      this.clearDraft();
      this.update({ status: "saved" });
    }
  }

  // ---- moving between notes ----------------------------------------------

  /** Brings back unsaved work, or else the last note that was open. */
  start(): Promise<void> {
    return this.enqueue(async () => {
      const { backend, storage } = this.options;
      const entries = await backend.list().catch(() => []);
      const exists = (name: string | null) =>
        entries.some((entry) => !entry.is_folder && entry.path === name);

      const draft = await this.storedDraft();
      if (draft) {
        this.hasDraft = true;
        this.show({ ...draft, content: usableContent(draft.content, draft.text) });
        this.onDisk = draft.onDisk && exists(draft.name);
        this.savedAt = draft.savedAt;
        this.revision++;
        this.update({ status: "unsaved" });
        this.scheduleSave();
        return;
      }

      const legacy = storage.getItem(LEGACY_TEXT_KEY);
      if (legacy?.trim()) {
        // 0.1 kept this copy even when the note was saved, but not its name.
        for (const entry of entries.filter((e) => !e.is_folder)) {
          const file = await backend.load(entry.path).catch(() => null);
          if (file?.text === legacy) {
            this.show(fromFile(file));
            this.opened(file.name, file.saved_at);
            storage.removeItem(LEGACY_TEXT_KEY);
            return;
          }
        }
        this.show({ name: null, content: textToContent(legacy), text: legacy, ...this.style() });
        this.touch();
        if (await this.storeDraft()) storage.removeItem(LEGACY_TEXT_KEY);
        return;
      }

      const last = storage.getItem(LAST_NOTE_KEY);
      if (last && exists(last)) {
        try {
          const file = await backend.load(last);
          this.show(fromFile(file));
          this.opened(last, file.saved_at);
        } catch (error) {
          this.options.onError(`Couldn't open "${last}": ${message(error)}`);
        }
      }
    });
  }

  private async storedDraft(): Promise<Draft | null> {
    try {
      const draft = JSON.parse((await this.options.backend.loadDraft()) ?? "null");
      return typeof draft?.text === "string" ? draft : null;
    } catch {
      return null;
    }
  }

  open(name: string): Promise<boolean> {
    return this.enqueue(async () => {
      if (name === this.state.note.name) return true;
      try {
        const file = await this.options.backend.load(name);
        if (!(await this.leave())) return false;
        this.show(fromFile(file));
        this.opened(name, file.saved_at);
        return true;
      } catch (error) {
        this.options.onError(`Couldn't open "${name}": ${message(error)}`);
        return false;
      }
    });
  }

  /** Starts a new note. It gets a name and a file once there is something in it. */
  create(): Promise<boolean> {
    return this.enqueue(async () => {
      if (!(await this.leave())) return false;
      this.show({ name: null, content: EMPTY_CONTENT, text: "", ...this.style() });
      this.options.storage.removeItem(LAST_NOTE_KEY);
      return true;
    });
  }

  /** Puts an empty note with this name on disk and opens it. */
  createNamed(name: string): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        const wanted = tidyName(name);
        if (!wanted || !(await this.leave())) return false;
        await this.establish(wanted, { content: EMPTY_CONTENT, text: "" });
        return true;
      } catch (error) {
        this.options.onError(message(error));
        return false;
      }
    });
  }

  /** Brings in writing from elsewhere. Resolves to the name it got, or null. */
  import(name: string, writing: Writing): Promise<string | null> {
    return this.enqueue(async () => {
      try {
        if (!(await this.leave())) return null;
        const wanted = tidyName(name) || "Imported";
        const entries = await this.options.backend.list();
        const taken = new Set(entries.filter((e) => !e.is_folder).map((e) => e.path.toLowerCase()));
        let free = wanted;
        for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${wanted} ${i}`;
        await this.establish(free, writing);
        return free;
      } catch (error) {
        this.options.onError(`Couldn't import: ${message(error)}`);
        return null;
      }
    });
  }

  private async establish(name: string, writing: Writing) {
    const { saved_at } = await this.options.backend.save(this.asFile(name, writing), { checkpoint: !!writing.text, overwrite: false });
    this.show({ ...pick(writing), name, ...this.style() });
    this.opened(name, saved_at);
  }

  /** Replaces the text of the open note, keeping what was there as a version. */
  replace(writing: Writing): Promise<boolean> {
    return this.enqueue(async () => {
      if (!(await this.write(true))) return false;
      this.show({ ...this.state.note, ...writing }, { keepPlace: true });
      this.revision++;
      return this.write(true);
    });
  }

  /** Saves until nothing is left unsaved, including typing done meanwhile. */
  private async leave(): Promise<boolean> {
    while (this.isDirty) {
      if (!(await this.write(false))) return false;
    }
    return true;
  }

  private show(note: Omit<OpenNote, "key">, { keepPlace = false } = {}) {
    this.draftSoon.cancel();
    this.saveSoon.cancel();
    clearTimeout(this.retry);
    if (!keepPlace) {
      this.onDisk = false;
      this.savedAt = undefined;
      this.recorder.open(note.text);
    }
    this.savedRevision = this.revision;
    const { name, content, text, font, fontSize } = note;
    this.read = () => ({ content, text });
    this.update({
      note: { key: this.state.note.key + 1, name, content, text, font, fontSize },
      status: "saved",
    });
  }

  private opened(name: string, savedAt: number | undefined) {
    this.onDisk = true;
    this.savedAt = savedAt;
    this.options.storage.setItem(LAST_NOTE_KEY, name);
  }

  // ---- organising --------------------------------------------------------

  /** Renames any note or folder, following along if the open note is affected. */
  rename(from: string | null, to: string, isFolder = false): Promise<boolean> {
    return this.enqueue(async () => {
      const { backend, storage, onError } = this.options;
      to = tidyName(to);
      if (!to || to === from) return false;
      try {
        const { note } = this.state;
        if (from === note.name && !this.onDisk) {
          const taken = (await backend.list()).some((e) => !e.is_folder && e.path === to);
          if (taken) throw `"${to}" already exists`;
          this.update({ note: { ...note, name: to } });
          if (this.isDirty) {
            void this.keepDraft();
            this.scheduleSave();
          }
          return true;
        }
        if (from === null) return false;
        await backend.rename(from, to, isFolder);
        const current = this.state.note.name;
        if (current !== null && this.affects(from, isFolder)) {
          const name = to + current.slice(from.length);
          this.update({ note: { ...this.state.note, name } });
          storage.setItem(LAST_NOTE_KEY, name);
          if (this.isDirty) void this.keepDraft();
        }
        return true;
      } catch (error) {
        onError(message(error));
        return false;
      }
    });
  }

  /** Moves a note or folder to the trash. The open note is saved first. */
  remove(name: string, isFolder = false): Promise<Trashed | null> {
    return this.enqueue(async () => {
      try {
        const affected = this.onDisk && this.affects(name, isFolder);
        if (affected && !(await this.leave())) return null;
        const trashed = await this.options.backend.remove(name, isFolder);
        if (affected) {
          this.show({ name: null, content: EMPTY_CONTENT, text: "", ...this.style() });
          this.options.storage.removeItem(LAST_NOTE_KEY);
        }
        return trashed;
      } catch (error) {
        this.options.onError(`Couldn't delete: ${message(error)}`);
        return null;
      }
    });
  }

  private affects(path: string, isFolder: boolean): boolean {
    const { name } = this.state.note;
    return name === path || (isFolder && !!name?.startsWith(`${path}/`));
  }

  /**
   * Before the window closes: saves if allowed to, and keeps a draft if not.
   * Resolves to false if there is writing that could not be put anywhere.
   */
  async close(): Promise<boolean> {
    this.draftSoon.cancel();
    const drafted = !this.isDirty || (await this.storeDraft());
    const saved = (this.options.autoSave() || !drafted) && (await this.save());
    await this.drafts;
    return drafted || saved;
  }

  // ---- plumbing ----------------------------------------------------------

  private style(): Style {
    const { font, fontSize } = this.state.note;
    return { font, fontSize };
  }

  private asFile(name: string, writing: Writing): WritingFile {
    const { font, fontSize } = this.state.note;
    return { ...pick(writing), name, font, font_size: fontSize, theme: this.options.theme() };
  }

  private blankNote(style: Style): OpenNote {
    return { key: 0, name: null, content: EMPTY_CONTENT, text: "", ...style };
  }

  /** Runs one operation at a time, in order. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }
}

/** Trims every part of a path such as "ideas / My note". */
export function tidyName(name: string): string {
  return name
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean)
    .join("/");
}

function pick({ content, text }: Writing): Writing {
  return { content, text };
}

function fromFile(file: WritingFile) {
  return {
    name: file.name,
    text: file.text,
    content: usableContent(file.content, file.text),
    font: file.font,
    fontSize: file.font_size,
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
