import { $dfs } from "@lexical/utils";
import {
  $createRangeSelection,
  $isElementNode,
  $isLineBreakNode,
  $isTextNode,
  $setSelection,
  type LexicalEditor,
} from "lexical";

interface Point {
  key: string;
  offset: number;
}

export interface Match {
  start: Point;
  end: Point;
}

interface Line {
  text: string;
  parts: { key: string; from: number }[];
}

/** Text on one line may be split into several nodes, for example around bold. */
function $lines(): Line[] {
  const lines: Line[] = [];
  let line: Line | null = null;
  for (const { node } of $dfs()) {
    if ($isTextNode(node)) {
      if (!line) lines.push((line = { text: "", parts: [] }));
      line.parts.push({ key: node.getKey(), from: line.text.length });
      line.text += node.getTextContent();
    } else if ($isLineBreakNode(node) || ($isElementNode(node) && !node.isInline())) {
      line = null;
    }
  }
  return lines;
}

const pattern = (query: string) => new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");

export const countIn = (text: string, query: string) => (query ? (text.match(pattern(query))?.length ?? 0) : 0);

export function $findMatches(query: string): Match[] {
  if (!query) return [];
  return $lines().flatMap(({ text, parts }) => {
    const locate = (at: number, isEnd: boolean): Point => {
      let part = parts[0];
      for (const next of parts) {
        if (isEnd ? next.from < at : next.from <= at) part = next;
      }
      return { key: part.key, offset: at - part.from };
    };
    return [...text.matchAll(pattern(query))].map((match) => ({
      start: locate(match.index, false),
      end: locate(match.index + match[0].length, true),
    }));
  });
}

export function $select({ start, end }: Match) {
  const selection = $createRangeSelection();
  selection.anchor.set(start.key, start.offset, "text");
  selection.focus.set(end.key, end.offset, "text");
  $setSelection(selection);
  return selection;
}

export function toRange(editor: LexicalEditor, { start, end }: Match): Range | null {
  const textOf = (key: string) => {
    let node: Node | null = editor.getElementByKey(key);
    while (node && node.nodeType !== Node.TEXT_NODE) node = node.firstChild;
    return node;
  };
  const [from, to] = [textOf(start.key), textOf(end.key)];
  if (!from || !to) return null;
  const range = document.createRange();
  range.setStart(from, Math.min(start.offset, from.textContent!.length));
  range.setEnd(to, Math.min(end.offset, to.textContent!.length));
  return range;
}
