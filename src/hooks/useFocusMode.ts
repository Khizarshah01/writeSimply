import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { isFullScreen, onFullScreen, setFullScreen } from "../lib/desktop";
import { showKeys } from "../lib/keys";
import type { ShowToast } from "./useToasts";

const MINUTE = 60_000;

/**
 * Focus mode: nothing but the writing. It is a place you go to and come back
 * from rather than a setting, so the app never starts in it.
 */
export function useFocusMode(fills: boolean, written: RefObject<number>, show: ShowToast) {
  const [focusing, setFocusing] = useState(false);
  const began = useRef({ at: 0, words: 0 });
  /** Whether it was focus mode that filled the screen, and should give it back. */
  const filled = useRef(false);

  const enter = useCallback(async () => {
    began.current = { at: Date.now(), words: written.current };
    setFocusing(true);
    show("info", `Press ${showKeys("escape")} to come back`);
    if (!fills || (await isFullScreen())) return;
    filled.current = true;
    await setFullScreen(true).catch(() => (filled.current = false));
  }, [fills, written, show]);

  const leave = useCallback(async () => {
    setFocusing(false);
    const minutes = Math.floor((Date.now() - began.current.at) / MINUTE);
    const words = Math.max(0, written.current - began.current.words);
    if (minutes && words) show("info", `${words.toLocaleString()} ${words === 1 ? "word" : "words"} in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
    if (!filled.current) return;
    filled.current = false;
    await setFullScreen(false).catch(() => {});
  }, [written, show]);

  // Leaving full screen some other way means you are done here, too.
  useEffect(
    () =>
      onFullScreen((on) => {
        if (on || !filled.current) return;
        filled.current = false;
        void leave();
      }),
    [leave],
  );

  const toggle = () => void (focusing ? leave() : enter());
  return { focusing, toggle, leave };
}
