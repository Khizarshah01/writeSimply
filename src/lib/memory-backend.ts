import type { Backend, Entry, Saved, SaveOptions, SearchHit, Trashed, WritingFile } from "./backend";

interface Contents {
  notes: Record<string, WritingFile>;
  folders: string[];
  versions: Record<string, { id: string; file: WritingFile }[]>;
  trash: { item: Trashed; notes: Record<string, WritingFile>; folders: string[]; replays?: Record<string, string> }[];
  replays?: Record<string, string>;
  stats: string | null;
  draft?: string | null;
}

const STORAGE_KEY = "writesimply-browser-notes";

const sameWriting = (a: WritingFile, b: WritingFile) => a.text === b.text && a.content === b.content;

/**
 * The backend without Rust: lets the interface run in a plain browser during
 * development, and stands in for the disk in tests. Data goes to `persist`.
 */
export class MemoryBackend implements Backend {
  private clock = 0;

  constructor(
    private data: Contents = { notes: {}, folders: [], versions: {}, trash: [], stats: null },
    private persist: (data: Contents) => void = () => {},
  ) {}

  static inBrowser(): MemoryBackend {
    const stored = localStorage.getItem(STORAGE_KEY);
    return new MemoryBackend(stored ? JSON.parse(stored) : undefined, (data) =>
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data)),
    );
  }

  private now(): number {
    this.clock = Math.max(this.clock + 1, Date.now());
    return this.clock;
  }

  async list(): Promise<Entry[]> {
    const folders = new Set(this.data.folders);
    for (const path of [...Object.keys(this.data.notes), ...this.data.folders]) {
      const parts = path.split("/");
      for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join("/"));
    }
    return [
      ...[...folders].map((path) => ({ path, is_folder: true, modified: 0 })),
      ...Object.values(this.data.notes).map((note) => ({
        path: note.name,
        is_folder: false,
        modified: note.saved_at ?? 0,
      })),
    ];
  }

  async load(name: string): Promise<WritingFile> {
    const note = this.data.notes[name];
    if (!note) throw `"${name}" was not found`;
    return { ...note };
  }

  async save(file: WritingFile, { checkpoint, overwrite }: SaveOptions): Promise<Saved> {
    const previous = this.data.notes[file.name];
    if (previous && !overwrite) throw `A note called "${file.name}" already exists`;
    const conflict = !!previous && file.saved_at !== undefined && file.saved_at !== previous.saved_at && !sameWriting(previous, file);
    const saved = { ...file, saved_at: this.now() };
    const versions = (this.data.versions[file.name] ??= []);
    if (previous && (conflict || versions.length === 0)) this.keep(versions, previous);
    this.data.notes[file.name] = saved;
    if (checkpoint) this.keep(versions, saved);
    this.persist(this.data);
    return { saved_at: saved.saved_at, conflict };
  }

  private keep(versions: Contents["versions"][string], file: WritingFile) {
    const newest = versions[versions.length - 1]?.file;
    if (newest && sameWriting(newest, file)) return;
    versions.push({ id: `${file.saved_at}-${this.now()}`, file });
  }

  async createFolder(name: string): Promise<void> {
    if (this.data.folders.includes(name)) throw `A folder called "${name}" already exists`;
    this.data.folders.push(name);
    this.persist(this.data);
  }

  async rename(from: string, to: string, isFolder: boolean): Promise<void> {
    const taken = (await this.list()).some((e) => e.path === to && e.is_folder === isFolder);
    if (taken) throw `"${to}" already exists`;
    const moved = (path: string) =>
      path === from ? to : isFolder && path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
    this.data.notes = Object.fromEntries(
      Object.values(this.data.notes).map((note) => {
        const name = moved(note.name);
        return [name, { ...note, name }];
      }),
    );
    this.data.versions = Object.fromEntries(
      Object.entries(this.data.versions).map(([name, versions]) => [moved(name), versions]),
    );
    this.data.replays = Object.fromEntries(Object.entries(this.data.replays ?? {}).map(([name, lines]) => [moved(name), lines]));
    if (isFolder) this.data.folders = this.data.folders.map(moved);
    this.persist(this.data);
  }

  async remove(name: string, isFolder: boolean): Promise<Trashed> {
    const inside = (path: string) => path === name || (isFolder && path.startsWith(`${name}/`));
    const notes = Object.fromEntries(Object.entries(this.data.notes).filter(([path]) => inside(path)));
    const deleted_at = this.now();
    const item = { id: String(deleted_at), name, is_folder: isFolder, deleted_at };
    const replays = Object.fromEntries(Object.entries(this.data.replays ?? {}).filter(([path]) => inside(path)));
    this.data.trash.push({ item, notes, folders: this.data.folders.filter(inside), replays });
    for (const path of Object.keys(replays)) delete this.data.replays![path];
    for (const path of Object.keys(notes)) delete this.data.notes[path];
    if (isFolder) this.data.folders = this.data.folders.filter((path) => !inside(path));
    this.persist(this.data);
    return item;
  }

  async listTrash(): Promise<Trashed[]> {
    return this.data.trash.map((t) => t.item).reverse();
  }

  async restore(id: string): Promise<Trashed> {
    const found = this.data.trash.find((t) => t.item.id === id);
    if (!found) throw "Unknown item";
    if (found.item.name in this.data.notes) throw `"${found.item.name}" already exists. Rename it first.`;
    Object.assign(this.data.notes, found.notes);
    this.data.replays = { ...this.data.replays, ...found.replays };
    this.data.folders.push(...found.folders);
    this.data.trash = this.data.trash.filter((t) => t !== found);
    this.persist(this.data);
    return found.item;
  }

  async versions(name: string) {
    return (this.data.versions[name] ?? [])
      .map(({ id, file }) => ({ id, saved_at: file.saved_at ?? 0 }))
      .reverse();
  }

  async loadVersion(name: string, id: string): Promise<WritingFile> {
    const version = this.data.versions[name]?.find((v) => v.id === id);
    if (!version) throw "Unknown version";
    return version.file;
  }

  async search(query: string): Promise<SearchHit[]> {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return Object.values(this.data.notes).flatMap(({ name, text }) => {
      const at = text.toLowerCase().indexOf(needle);
      if (at < 0 && !name.toLowerCase().includes(needle)) return [];
      return {
        name,
        count: text.toLowerCase().split(needle).length - 1,
        before: at < 0 ? text.slice(0, 90) : text.slice(Math.max(0, at - 32), at),
        hit: at < 0 ? "" : text.slice(at, at + needle.length),
        after: at < 0 ? "" : text.slice(at + needle.length, at + needle.length + 70),
      };
    });
  }

  async appendReplay(name: string, lines: string) {
    this.data.replays = { ...this.data.replays, [name]: (this.data.replays?.[name] ?? "") + lines };
    this.persist(this.data);
  }

  async loadReplay(name: string) {
    return this.data.replays?.[name] ?? null;
  }

  async forgetReplay(name: string) {
    delete this.data.replays?.[name];
    this.persist(this.data);
  }

  async loadStats() {
    return this.data.stats;
  }

  async saveStats(json: string) {
    this.data.stats = json;
    this.persist(this.data);
  }

  async loadDraft() {
    return this.data.draft ?? null;
  }

  async saveDraft(json: string | null) {
    this.data.draft = json;
    this.persist(this.data);
  }

  async exportFile(name: string, extension: string, contents: string | Blob) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([contents]));
    link.download = `${name}.${extension}`;
    link.click();
    URL.revokeObjectURL(link.href);
    return link.download;
  }

  importFile(): Promise<{ name: string; contents: string } | null> {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), {
        type: "file",
        accept: ".md,.markdown,.txt",
      });
      input.oncancel = () => resolve(null);
      input.onchange = async () => {
        const file = input.files?.[0];
        resolve(file ? { name: file.name.replace(/\.[^.]+$/, ""), contents: await file.text() } : null);
      };
      input.click();
    });
  }

  async revealNotes() {
    throw "Notes live in browser storage here";
  }
}
