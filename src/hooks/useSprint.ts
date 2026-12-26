import { useCallback, useEffect, useRef, useState } from "react";

const MIN_MINUTES = 1;
const MAX_MINUTES = 120;

/** The writing timer. Runs against the clock, so a sleeping laptop can't stretch it. */
export function useSprint(onFinish: (minutes: number) => void) {
  const [minutes, setMinutes] = useState(() => Number(localStorage.getItem("sprintMinutes")) || 15);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      setNow(Date.now());
      if (Date.now() < endsAt) return;
      setEndsAt(null);
      new Audio("/ding.mp3").play().catch((error) => console.error("Couldn't play the bell:", error));
      finish.current(minutes);
    };
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [endsAt, minutes]);

  const adjust = useCallback((change: number) => {
    setMinutes((current) => {
      const next = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, current + change));
      localStorage.setItem("sprintMinutes", String(next));
      return next;
    });
  }, []);

  const toggle = useCallback(() => {
    setNow(Date.now());
    setEndsAt((current) => (current === null ? Date.now() + minutes * 60_000 : null));
  }, [minutes]);

  const seconds = endsAt === null ? minutes * 60 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  return { running: endsAt !== null, seconds, toggle, adjust };
}
