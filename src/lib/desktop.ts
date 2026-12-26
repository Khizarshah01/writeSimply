import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { IS_MAC } from "./keys";

/* The window around the app: a real one on the desktop, a tab in development. */

export const isFullScreen = async () => (isTauri() ? getCurrentWindow().isFullscreen() : !!document.fullscreenElement);

export async function setFullScreen(on: boolean): Promise<void> {
  if (on === (await isFullScreen())) return;
  if (isTauri()) await getCurrentWindow().setFullscreen(on);
  else if (on) await document.documentElement.requestFullscreen();
  else await document.exitFullscreen();
}

/** Calls back when the window enters or leaves full screen, whoever asked for it. */
export function onFullScreen(listener: (on: boolean) => void): () => void {
  let known = false;
  let stopped = false;
  const check = async () => {
    const on = await isFullScreen();
    if (stopped || on === known) return;
    known = on;
    listener(on);
  };
  void check();
  if (!isTauri()) {
    document.addEventListener("fullscreenchange", check);
    return () => {
      stopped = true;
      document.removeEventListener("fullscreenchange", check);
    };
  }
  const stop = getCurrentWindow().onResized(() => void check());
  return () => {
    stopped = true;
    void stop.then((stop) => stop());
  };
}

/** The window closes once `mayClose` resolves to true. */
export function onClosing(mayClose: () => Promise<boolean>): () => void {
  if (!isTauri()) return () => {};
  const stop = getCurrentWindow().onCloseRequested(async (event) => {
    if (!(await mayClose())) event.preventDefault();
  });
  return () => void stop.then((stop) => stop());
}

export const closeAnyway = () => void getCurrentWindow().destroy();

/**
 * On a Mac the page reaches up behind the window's buttons, so the top bar
 * leaves room for them, except in full screen, where they are gone.
 */
export function markTitleBar() {
  if (!isTauri() || !IS_MAC) return;
  const mark = (full: boolean) => (document.documentElement.dataset.buttons = full ? "none" : "mac");
  mark(false);
  onFullScreen(mark);
}
