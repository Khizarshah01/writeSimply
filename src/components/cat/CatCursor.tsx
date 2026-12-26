import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { Cat } from "./cat";
import { drawBubble, drawParticle } from "./extras";
import { LooseLetter } from "./letter";
import { SIZE, drawCat, type CoatId } from "./rig";
import { knock, meow, purr } from "./voice";

const WIDTH = 220;
const HEIGHT = 200;
/** Where on the canvas the cat stands. */
const GROUND = { x: WIDTH / 2, y: 155 };

const RESTING_FRAME = 1 / 24;
const SLEEPING_FRAME = 1 / 10;
/** Longest step in time, so it doesn't leap after the window was hidden. */
const LONGEST_STEP = 1 / 8;

/** What stays clickable when the cat is in front of it. */
const CONTROLS = "a, button, input, select, textarea, label, [role=button], [role=switch], [role=option]";

export interface CatHandle {
  react: Cat["react"];
  dare: Cat["dare"];
}

interface CatCursorProps {
  coat: CoatId;
  sounds: boolean;
  /** Music is on, so it nods along. */
  dancing: boolean;
  /** It may knock a letter off when you stop writing. */
  playful: boolean;
  theme: string;
  /** Where it was let in; null when it has been here since the app opened. */
  door: { x: number; y: number } | null;
  ref: Ref<CatHandle>;
}

/**
 * A cat that follows the pointer. The canvas itself lets every click through;
 * only a press on the cat, with no control beneath it, picks the cat up.
 */
export default function CatCursor({ coat, sounds, dancing, playful, theme, door, ref }: CatCursorProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cat = useRef<Cat | null>(null);
  const latest = useRef({ coat, sounds, dancing, playful, door });
  latest.current = { coat, sounds, dancing, playful, door };
  const colors = useRef({ ink: "#222", panel: "#fff", line: "#ddd" });

  useImperativeHandle(ref, () => ({ react: (moment) => cat.current?.react(moment), dare: () => cat.current?.dare() ?? false }), []);

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const read = (name: string) => style.getPropertyValue(name).trim();
    colors.current = { ink: read("--ink"), panel: read("--panel"), line: read("--muted") };
  }, [theme]);

  // A new coat gets shown off.
  const worn = useRef(coat);
  useEffect(() => {
    if (worn.current !== coat) cat.current?.react("hello");
    worn.current = coat;
  }, [coat]);

  useEffect(() => {
    const element = canvas.current!;
    const ctx = element.getContext("2d")!;
    let letter: LooseLetter | null = null;
    const putBack = () => {
      letter?.remove();
      letter = null;
    };
    const it = new Cat({
      door: latest.current.door,
      width: innerWidth,
      height: innerHeight,
      calm: matchMedia("(prefers-reduced-motion: reduce)").matches,
      onSound: (sound, pitch) => {
        if (!latest.current.sounds) return;
        if (sound === "meow") void meow(pitch);
        else void purr();
      },
      findPrey: () => {
        putBack();
        const page = document.querySelector<HTMLElement>(".writing");
        letter = page && LooseLetter.find(page, (force) => latest.current.sounds && void knock(force));
        return letter?.box ?? null;
      },
      onPaw: (way, falls) => (falls ? letter?.push(way) : letter?.tap(way)),
    });
    cat.current = it;

    const draw = () => {
      const ratio = devicePixelRatio;
      if (element.width !== WIDTH * ratio) [element.width, element.height] = [WIDTH * ratio, HEIGHT * ratio];
      element.style.transform = `translate(${it.x - GROUND.x}px, ${it.y - GROUND.y}px)`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      ctx.translate(GROUND.x, GROUND.y);
      drawCat(ctx, it.figure(), latest.current.coat);
      ctx.translate(0, -it.height * SIZE);
      for (const particle of it.particles) drawParticle(ctx, particle, colors.current.line);
      if (it.bubble) drawBubble(ctx, it.bubble.text, it.x > innerWidth / 2 ? -1 : 1, colors.current);
    };

    const moveLetter = (dt: number) => {
      if (!letter) return;
      const { hasFallen } = letter.tumble;
      if (!it.pranking && hasFallen && it.idle < 0.3) letter.tumble.goHome();
      if ((!it.pranking && !hasFallen) || !letter.update(dt)) putBack();
    };

    const root = document.documentElement;
    const pointer = { x: -1, y: -1, over: null as Element | null, down: false };
    const canGrab = () => !pointer.down && it.covers(pointer.x, pointer.y) && !!pointer.over && !pointer.over.closest(CONTROLS);
    /** Turns the pointer into an open or a closed hand. */
    const showHand = () => {
      const hand = it.held ? "holding" : canGrab() ? "near" : undefined;
      if (root.dataset.cat === hand) return;
      if (hand) root.dataset.cat = hand;
      else delete root.dataset.cat;
    };

    let frame = 0;
    let before = performance.now();
    let waited = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      waited += (now - before) / 1000;
      before = now;
      if (waited < (it.lively || letter?.tumble.isMoving ? 0 : it.asleep ? SLEEPING_FRAME : RESTING_FRAME)) return;
      it.dancing = latest.current.dancing;
      it.playful = latest.current.playful;
      const dt = Math.min(waited, LONGEST_STEP);
      it.update(dt);
      moveLetter(dt);
      waited = 0;
      draw();
      showHand();
    };
    // A covered window gets no animation frames, so the first one can't wait.
    draw();
    frame = requestAnimationFrame(tick);

    const listening = new AbortController();
    const on = <K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void, passive = true) =>
      window.addEventListener(type, listener, { signal: listening.signal, capture: true, passive });
    const point = (e: PointerEvent) => Object.assign(pointer, { x: e.clientX, y: e.clientY, over: e.target instanceof Element ? e.target : null });

    /** The last press was on the cat, so the page hears nothing of it. */
    let grabbed = false;
    const keep = (e: Event) => {
      if (!grabbed) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const letGo = () => {
      pointer.down = false;
      it.release();
      showHand();
    };
    // Whatever may change the text or move it puts the letter back at once.
    const tidy = () => {
      it.callOff();
      putBack();
    };
    on("keydown", tidy);
    on("wheel", tidy);
    on("pointerdown", tidy);
    on("resize", tidy);
    on("pointermove", (e) => {
      if (!it.held) point(e);
      it.move(e.clientX, e.clientY);
    });
    on("pointerdown", (e) => {
      point(e);
      grabbed = e.button === 0 && canGrab() && it.grab(e.clientX, e.clientY);
      pointer.down = true;
      if (!grabbed) return it.press(e.button === 2 ? "right" : "left");
      // Goes on beyond the edge of the window, and nothing beneath lights up.
      root.setPointerCapture(e.pointerId);
      showHand();
      e.stopPropagation();
    });
    // Without its default the press can't move the caret or start a selection.
    on("mousedown", keep, false);
    on("click", keep, false);
    on("dblclick", (e) => (grabbed ? keep(e) : it.doublePress()), false);
    on("pointerup", letGo);
    on("pointercancel", letGo);
    on("blur", letGo);
    on("wheel", (e) => it.scroll(e.deltaY));
    on("resize", () => it.resize(innerWidth, innerHeight));
    on("keydown", (e) => {
      const writes = e.key.length === 1 || e.key === "Enter" || e.key === "Backspace";
      if (writes && !e.metaKey && !e.ctrlKey && (e.target as Element).closest?.(".writing")) it.type(e.key);
    });

    return () => {
      cancelAnimationFrame(frame);
      listening.abort();
      putBack();
      delete root.dataset.cat;
      cat.current = null;
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      style={{ width: WIDTH, height: HEIGHT }}
      className="cat no-print pointer-events-none fixed top-0 left-0 z-[90] will-change-transform"
    />
  );
}
