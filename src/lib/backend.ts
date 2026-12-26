import { invoke, isTauri } from "@tauri-apps/api/core";

/** A note as stored on disk. Mirrors `WritingFile` in storage.rs. */
export interface WritingFile {
  name: string;
  text: string;
  /** Formatted document. Missing in notes saved by writeSimply 0.1. */
  content?: string;
  font: string;
  font_size: number;
  theme: string;
  /** When saving: what was on disk when it was last read, to notice other changes. */
  saved_at?: number;
}

export interface Saved {
  saved_at: number;
  /** Something else had changed the note. What it wrote is kept as a version. */
  conflict: boolean;
}

export interface Entry {
  path: string;
  is_folder: boolean;
  modified: number;
}

export interface Version {
  id: string;
  saved_at: number;
}

export interface Trashed {
  id: string;
  name: string;
  is_folder: boolean;
  deleted_at: number;
}

export interface SearchHit {
  name: string;
  count: number;
  before: string;
  hit: string;
  after: string;
}

export interface Song {
  name: string;
  path: string;
}

export interface SaveOptions {
  /** Keep a version of this exact text. */
  checkpoint: boolean;
  /** Allow replacing a note that already has this name. */
  overwrite: boolean;
}

export interface Backend {
  list(): Promise<Entry[]>;
  load(name: string): Promise<WritingFile>;
  save(file: WritingFile, options: SaveOptions): Promise<Saved>;
  createFolder(name: string): Promise<void>;
  rename(from: string, to: string, isFolder: boolean): Promise<void>;
  remove(name: string, isFolder: boolean): Promise<Trashed>;
  listTrash(): Promise<Trashed[]>;
  restore(id: string): Promise<Trashed>;
  versions(name: string): Promise<Version[]>;
  loadVersion(name: string, id: string): Promise<WritingFile>;
  search(query: string): Promise<SearchHit[]>;
  /** Adds lines to the record of how a note was written. */
  appendReplay(name: string, lines: string): Promise<void>;
  loadReplay(name: string): Promise<string | null>;
  /** Deletes that record for good. */
  forgetReplay(name: string): Promise<void>;
  loadStats(): Promise<string | null>;
  saveStats(json: string): Promise<void>;
  loadDraft(): Promise<string | null>;
  /** Null removes the draft. */
  saveDraft(json: string | null): Promise<void>;
  /** Resolves to where the file went, or null if the user cancelled. */
  exportFile(name: string, extension: string, contents: string | Blob): Promise<string | null>;
  importFile(): Promise<{ name: string; contents: string } | null>;
  revealNotes(): Promise<void>;
}

const desktop: Backend = {
  list: () => invoke("list_notes"),
  load: (name) => invoke("load_note", { name }),
  save: (file, options) => invoke("save_note", { file, ...options }),
  createFolder: (name) => invoke("create_folder", { name }),
  rename: (from, to, isFolder) => invoke("rename_item", { from, to, isFolder }),
  remove: (name, isFolder) => invoke("delete_item", { name, isFolder }),
  listTrash: () => invoke("list_trash"),
  restore: (id) => invoke("restore_item", { id }),
  versions: (name) => invoke("list_versions", { name }),
  loadVersion: (name, id) => invoke("load_version", { name, id }),
  search: (query) => invoke("search_notes", { query }),
  appendReplay: (name, lines) => invoke("append_replay", { name, lines }),
  loadReplay: (name) => invoke("load_replay", { name }),
  forgetReplay: (name) => invoke("forget_replay", { name }),
  loadStats: () => invoke("load_stats"),
  saveStats: (json) => invoke("save_stats", { json }),
  loadDraft: () => invoke("load_draft"),
  saveDraft: (json) => invoke("save_draft", { json }),
  // As bytes, not as JSON: a film is large. Headers take plain ASCII only.
  exportFile: async (name, extension, contents) =>
    invoke("export_file", new Uint8Array(await new Blob([contents]).arrayBuffer()), {
      headers: { file: JSON.stringify({ name, extension }).replace(/[^ -~]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`) },
    }),
  importFile: () => invoke("import_file"),
  revealNotes: () => invoke("reveal_notes"),
};

/** The Rust backend in the app; browser storage when run with `npm run dev`. */
export async function connectBackend(): Promise<Backend> {
  if (isTauri()) return desktop;
  const { MemoryBackend } = await import("./memory-backend");
  return MemoryBackend.inBrowser();
}
