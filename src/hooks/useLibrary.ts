import { useCallback, useEffect, useState } from "react";
import type { Backend, Entry, Trashed } from "../lib/backend";
import { fromMarkdown } from "../lib/document";
import type { DocumentSession, SaveStatus } from "../lib/session";
import { baseName } from "../lib/tree";
import type { ShowToast } from "./useToasts";

/** All notes and the trash, and what can be done with them. */
export function useLibrary(backend: Backend, session: DocumentSession, name: string | null, status: SaveStatus, show: ShowToast) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [trash, setTrash] = useState<Trashed[]>([]);

  const refresh = useCallback(async () => {
    try {
      const [notes, deleted] = await Promise.all([backend.list(), backend.listTrash()]);
      setEntries(notes);
      setTrash(deleted);
    } catch (error) {
      show("error", `Couldn't list your notes: ${error}`);
    }
  }, [backend, show]);

  // The list changes when a note gets its first save or a new name.
  useEffect(() => void refresh(), [refresh, name, status === "saved"]);

  /** Creates an empty note or folder. Resolves to false if it couldn't. */
  const create = async (path: string, isFolder: boolean) => {
    try {
      if (!isFolder) return await session.createNamed(path);
      await backend.createFolder(path);
      return true;
    } catch (error) {
      show("error", String(error));
      return false;
    } finally {
      void refresh();
    }
  };

  const rename = async (from: string, to: string, isFolder: boolean) => {
    const renamed = await session.rename(from, to, isFolder);
    void refresh();
    return renamed;
  };

  const restore = async (item: Trashed, thenOpen = false) => {
    try {
      await backend.restore(item.id);
      if (thenOpen) await session.open(item.name);
      else show("success", `"${baseName(item.name)}" is back`);
    } catch (error) {
      show("error", String(error));
    }
    void refresh();
  };

  const remove = async (path: string, isFolder: boolean) => {
    const wasOpen = session.getState().note.name === path;
    const item = await session.remove(path, isFolder);
    if (!item) return;
    void refresh();
    show("info", `Deleted "${baseName(path)}"`, { label: "Undo", run: () => void restore(item, wasOpen) });
  };

  const importFile = async () => {
    try {
      const file = await backend.importFile();
      const imported = file && (await session.import(file.name, fromMarkdown(file.contents)));
      if (!imported) return;
      void refresh();
      show("success", `Imported "${imported}"`);
    } catch (error) {
      show("error", `Couldn't import: ${error}`);
    }
  };

  const reveal = async () => {
    try {
      await backend.revealNotes();
    } catch (error) {
      show("error", String(error));
    }
  };

  return { entries, trash, refresh, create, rename, remove, restore, importFile, reveal };
}
