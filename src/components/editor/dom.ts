import type { LexicalEditor } from "lexical";

/** The scrolling page an editor sits in. */
export const scrollerOf = (root: HTMLElement) => root.closest<HTMLElement>(".page")!;

/** Gives the keyboard back to the text. By itself, WebKit would scroll away from a selection. */
export function refocus(editor: LexicalEditor | null) {
  const root = editor?.getRootElement();
  if (!editor || !root) return;
  const page = scrollerOf(root);
  const { scrollTop } = page;
  const stay = () => void (page.scrollTop = scrollTop);
  editor.focus(() => {
    stay();
    setTimeout(stay);
  });
}

/** Where the cursor is. An empty line has no text to measure, so use the line. */
export function caretRect(selection: Selection): DOMRect {
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (rect.height > 0) return rect;
  const { anchorNode, anchorOffset } = selection;
  const element =
    anchorNode instanceof Element
      ? (anchorNode.children[anchorOffset] ?? anchorNode)
      : (anchorNode?.parentElement ?? document.body);
  return element.getBoundingClientRect();
}
