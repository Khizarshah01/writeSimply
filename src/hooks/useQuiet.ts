import { useCallback, useEffect, useRef, useState } from "react";

/** Keystrokes before the bars step aside, so a quick fix doesn't make them blink. */
const QUIET_AFTER = 6;

/** True while someone is writing; false again as soon as the mouse moves. */
export function useQuiet() {
  const [quiet, setQuiet] = useState(false);
  const keystrokes = useRef(0);
  const onKeystroke = useCallback(() => {
    if (++keystrokes.current > QUIET_AFTER) setQuiet(true);
  }, []);
  const wake = useCallback(() => {
    keystrokes.current = 0;
    setQuiet(false);
  }, []);
  useEffect(() => {
    // Some systems report a move when only the page has scrolled.
    const onMove = (event: MouseEvent) => (event.movementX || event.movementY) && wake();
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [wake]);
  return { quiet, onKeystroke, wake };
}
