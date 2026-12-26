import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend } from "../lib/backend";
import type { OpenNote } from "../lib/session";
import { Soon } from "../lib/soon";
import { addWords, countWords, parseLog, type DayLog } from "../lib/stats";

const COUNT = { wait: 200, limit: 1000 };
const STORE = { wait: 2000, limit: 15_000 };

/** Counts the open note's words and logs what is written each day. */
export function useWordCount(backend: Backend, note: OpenNote) {
  const [words, setWords] = useState(0);
  const [log, setLog] = useState<DayLog>({});
  /** Words written since the app started; sprints measure against it. */
  const written = useRef(0);
  const counted = useRef(0);
  const loaded = useRef(false);
  const latest = useRef(log);
  latest.current = log;
  const read = useRef<() => string>(() => "");

  const [storeSoon] = useState(
    () => new Soon(() => void backend.saveStats(JSON.stringify({ days: latest.current })).catch(console.error), STORE.wait, STORE.limit),
  );
  const [countSoon] = useState(
    () =>
      new Soon(() => {
        const count = countWords(read.current());
        const change = count - counted.current;
        counted.current = count;
        setWords(count);
        if (!change) return;
        written.current += change;
        latest.current = addWords(latest.current, new Date(), change);
        setLog(latest.current);
        // Until the log has been read, saving would replace it with today alone.
        if (loaded.current) storeSoon.ask();
      }, COUNT.wait, COUNT.limit),
  );

  useEffect(() => {
    let stale = false;
    backend
      .loadStats()
      .then((json) => {
        // The log is added to what is here, so it must arrive only once.
        if (stale) return;
        const early = Object.entries(latest.current);
        latest.current = early.reduce((days, [day, n]) => ({ ...days, [day]: (days[day] ?? 0) + n }), parseLog(json));
        setLog(latest.current);
        loaded.current = true;
        if (early.length) storeSoon.ask();
      })
      .catch((error) => console.error("Writing days could not be loaded:", error));
    return () => {
      stale = true;
    };
  }, [backend, storeSoon]);

  // A different note, or a restored version, is a new starting point rather
  // than words written.
  useEffect(() => {
    countSoon.cancel();
    counted.current = countWords(note.text);
    setWords(counted.current);
  }, [note.key]);

  const onText = useCallback(
    (text: () => string) => {
      read.current = text;
      countSoon.ask();
    },
    [countSoon],
  );

  /** Counts and stores what is still waiting, before the note or the window goes. */
  const flush = useCallback(() => {
    if (countSoon.pending) countSoon.now();
    if (storeSoon.pending) storeSoon.now();
  }, [countSoon, storeSoon]);

  return { words, log, onText, written, flush };
}
