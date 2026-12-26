import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getSelection, $isRangeSelection } from "lexical";
import { useEffect, useLayoutEffect } from "react";
import type { FocusOn } from "../../lib/appearance";
import { caretRect, scrollerOf } from "./dom";
import { $selectedUnits, litPart } from "./focus";

/** How far down the page the current line is held. */
const HELD_LINE = 0.42;
/** Milliseconds in which it covers about two thirds of the way there. */
const GLIDE = 90;
const LIT = "lit";

interface FocusPluginProps {
  /** Hold the line being written in place. */
  centered: boolean;
  /** What stays lit while the rest dims; null outside focus mode. */
  lit: FocusOn | null;
}

export default function FocusPlugin({ centered, lit }: FocusPluginProps) {
  const [editor] = useLexicalComposerContext();

  // The room above the first line comes and goes without the text jumping.
  useLayoutEffect(() => {
    const root = editor.getRootElement();
    if (!root) return;
    const page = scrollerOf(root);
    const top = () => root.firstElementChild?.getBoundingClientRect().top ?? 0;
    const before = top();
    page.dataset.centered = String(centered);
    page.scrollTop += top() - before;
  }, [editor, centered]);

  useEffect(() => {
    const root = editor.getRootElement();
    if (!centered || !root) return;
    const page = scrollerOf(root);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let withMouse = false;

    /** How far the cursor is from its place, or 0 when it should be left alone. */
    const drift = () => {
      const selection = window.getSelection();
      if (withMouse || !selection?.isCollapsed || !root.contains(selection.anchorNode)) return 0;
      const frame = page.getBoundingClientRect();
      return caretRect(selection).top - frame.top - frame.height * HELD_LINE;
    };

    // Glides by hand: the browser scrolls to the cursor after every key, which
    // would cut its own smooth scrolling short.
    let frame = 0;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
      frame = 0;
    };
    const settle = () => {
      stop();
      page.scrollTop += drift();
    };
    const hold = () => {
      if (frame || Math.abs(drift()) <= 2) return;
      if (calm) return settle();
      let before = performance.now();
      const step = (now: number) => {
        const left = drift();
        const at = page.scrollTop;
        const part = Math.abs(left) * (1 - Math.exp((before - now) / GLIDE));
        page.scrollTop += Math.sign(left) * Math.min(Math.abs(left), Math.max(1, part));
        before = now;
        if (Math.abs(left) < 1 || (page.scrollTop === at && part >= 1)) stop();
        else frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      // A covered window gets no frames.
      deadline = setTimeout(settle, 1000);
    };

    // Moving the page under the mouse would pull the text away from the pointer.
    const onMouse = () => {
      withMouse = true;
      stop();
    };
    const onKey = () => (withMouse = false);
    root.addEventListener("pointerdown", onMouse);
    page.addEventListener("wheel", onMouse, { passive: true });
    root.addEventListener("keydown", onKey);
    const unlisten = editor.registerUpdateListener(hold);
    let height = page.clientHeight;
    const resized = new ResizeObserver(() => {
      if (height !== page.clientHeight) settle();
      height = page.clientHeight;
    });
    hold();
    resized.observe(page);
    return () => {
      stop();
      unlisten();
      resized.disconnect();
      root.removeEventListener("pointerdown", onMouse);
      page.removeEventListener("wheel", onMouse);
      root.removeEventListener("keydown", onKey);
    };
    // Entering focus mode brings the line back, even in typewriter mode.
  }, [editor, centered, !!lit]);

  useEffect(() => {
    const root = editor.getRootElement();
    if (!lit || lit === "page" || !root) return;
    const canPaint = "highlights" in CSS;
    let units = new Set<HTMLElement>();

    const light = () => {
      const { keys, collapsed } = editor.getEditorState().read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return { keys: null, collapsed: false };
        return { keys: $selectedUnits(selection), collapsed: selection.isCollapsed() };
      });
      // Without a cursor, what was lit last stays lit.
      const next = keys
        ? new Set([...keys].map((key) => editor.getElementByKey(key)).filter((element) => element !== null))
        : new Set([...units].filter((element) => element.isConnected));
      for (const element of units) if (!next.has(element)) element.classList.remove("is-current");
      for (const element of next) element.classList.add("is-current");
      units = next;

      const selection = window.getSelection();
      const [block] = units;
      const part = canPaint && collapsed && block?.contains(selection?.focusNode ?? null) ? litPart(block, selection!, lit) : null;
      if (part) CSS.highlights.set(LIT, new Highlight(part));
      else if (canPaint) CSS.highlights.delete(LIT);
      // With nothing to light up, nothing dims either.
      if (units.size) root.dataset.lit = part ? "part" : "all";
      else delete root.dataset.lit;
    };
    // Scrolling away is reading: all of it lights up until the cursor moves.
    const read = () => delete root.dataset.lit;
    const page = scrollerOf(root);
    page.addEventListener("wheel", read, { passive: true });
    const stop = editor.registerUpdateListener(light);
    light();
    return () => {
      stop();
      page.removeEventListener("wheel", read);
      delete root.dataset.lit;
      for (const element of units) element.classList.remove("is-current");
      if (canPaint) CSS.highlights.delete(LIT);
    };
  }, [editor, lit]);

  // Entering focus mode puts the cursor back in the text, unless it is there
  // already: the editor may not have noticed a click just before.
  useEffect(() => {
    if (lit && editor.getRootElement() !== document.activeElement) editor.focus();
  }, [editor, lit]);

  return null;
}
