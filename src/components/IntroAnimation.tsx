import { useEffect, useState } from "react";
import { TextAnimate } from "./ui/text-animate";

const FADE = 500;
const SEEN_KEY = "welcomed";

/**
 * A brief welcome over the app, which is already usable underneath. After the
 * first time, the app opens straight to the writing.
 */
export default function IntroAnimation() {
  const [phase, setPhase] = useState<"shown" | "fading" | "gone">(() =>
    localStorage.getItem(SEEN_KEY) || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "gone" : "shown",
  );

  // Timers, not animation events: those never fire while the window is covered.
  useEffect(() => {
    localStorage.setItem(SEEN_KEY, "true");
    if (phase === "gone") return;
    if (phase === "fading") {
      const timer = setTimeout(() => setPhase("gone"), FADE);
      return () => clearTimeout(timer);
    }
    const hide = () => setPhase("fading");
    const timer = setTimeout(hide, 1400);
    window.addEventListener("keydown", hide);
    window.addEventListener("pointerdown", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", hide);
      window.removeEventListener("pointerdown", hide);
    };
  }, [phase]);

  if (phase === "gone") return null;
  return (
    <div
      aria-hidden
      style={{ transitionDuration: `${FADE}ms` }}
      className={`no-print pointer-events-none fixed inset-0 z-[100] flex items-center justify-center bg-bg transition-opacity ${phase === "fading" ? "opacity-0" : ""}`}
    >
      <TextAnimate animation="blurInUp" by="character" className="text-3xl font-medium tracking-wide" delay={0.1}>
        Welcome to writeSimply
      </TextAnimate>
    </div>
  );
}
