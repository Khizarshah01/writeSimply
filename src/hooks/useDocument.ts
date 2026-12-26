import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Backend } from "../lib/backend";
import { closeAnyway, onClosing } from "../lib/desktop";
import { DocumentSession } from "../lib/session";
import type { Preferences } from "./usePreferences";
import type { ShowToast } from "./useToasts";

/** The open note, from bringing it back at the start to keeping it safe at the end. */
export function useDocument(backend: Backend, preferences: Preferences, theme: string, show: ShowToast) {
  // The session outlives any render, so it reads settings through this.
  const latest = useRef({ preferences, theme });
  latest.current = { preferences, theme };

  const [session] = useState(
    () =>
      new DocumentSession({
        backend,
        storage: localStorage,
        style: { font: preferences.font, fontSize: preferences.fontSize },
        theme: () => latest.current.theme,
        autoSave: () => latest.current.preferences.autoSave,
        remember: () => latest.current.preferences.replays,
        onError: (message) => show("error", message),
        onNotice: (message) => show("info", message),
      }),
  );
  const { note, status } = useSyncExternalStore(session.subscribe, session.getState);

  const [ready, setReady] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void session.start().finally(() => setReady(true));
  }, [session]);

  useEffect(() => session.scheduleSave(), [session, preferences.autoSave]);

  return { session, note, status, ready };
}

/** Puts everything on disk when you turn away, and before the window closes. */
export function useSafeKeeping(session: DocumentSession, flush: () => void, show: ShowToast) {
  useEffect(() => {
    const keep = () => {
      flush();
      void session.keepDraft();
    };
    window.addEventListener("pagehide", keep);
    window.addEventListener("blur", keep);
    const stop = onClosing(async () => {
      flush();
      const isSafe = await session.close().catch(() => false);
      if (!isSafe) {
        show("error", "Your latest writing couldn't be stored, so the window stays open. Copy it somewhere safe first.", {
          label: "Close anyway",
          run: closeAnyway,
        });
      }
      return isSafe;
    });
    return () => {
      keep();
      window.removeEventListener("pagehide", keep);
      window.removeEventListener("blur", keep);
      stop();
    };
  }, [session, flush, show]);
}
