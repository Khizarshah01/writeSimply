import { $isListItemNode } from "@lexical/list";
import { $dfs, $findMatchingParent } from "@lexical/utils";
import { $isElementNode, type LexicalNode, type NodeKey, type RangeSelection } from "lexical";

/** A dot after one of these doesn't end a sentence. */
const ABBREVIATION = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e)\.\s*$/i;

const segmenter = "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "sentence" }) : null;

/** Start and end of the sentence the cursor is in, without the space after it. */
export function sentenceAt(text: string, offset: number): [number, number] {
  let start = 0;
  let end = text.length;
  if (segmenter) {
    for (const { segment, index } of segmenter.segment(text)) {
      end = index + segment.length;
      if (ABBREVIATION.test(text.slice(start, end)) && end < text.length) continue;
      if (offset < end || end === text.length) break;
      start = end;
    }
  }
  return [start, start + text.slice(start, end).trimEnd().length];
}

/** Start and end of the line the cursor is in, from one line break to the next. */
export function lineAt(text: string, offset: number): [number, number] {
  const end = text.indexOf("\n", offset);
  return [offset && text.lastIndexOf("\n", offset - 1) + 1, end < 0 ? text.length : end];
}

/**
 * The part of a block to keep lit, as a range on the page. Null means all of
 * it; an empty range means a new line on which nothing has been written yet.
 */
export function litPart(block: HTMLElement, selection: Selection, by: "sentence" | "paragraph"): Range | null {
  const { focusNode, focusOffset } = selection;
  // Beside a line break the cursor is not in any text, but between two nodes.
  const beside = focusNode instanceof Text ? null : focusNode?.childNodes[focusOffset];
  const pieces: { node: Text; at: number }[] = [];
  let text = "";
  let caret = -1;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node === beside) caret = text.length;
    if (node instanceof Text) {
      if (node === focusNode) caret = text.length + focusOffset;
      pieces.push({ node, at: text.length });
      text += node.data;
    } else if (node.nodeName === "BR") {
      text += "\n";
    }
  }
  // Old notes, and many habits, have line breaks where others have paragraphs.
  if (!text.trim() || (by === "paragraph" && !text.includes("\n"))) return null;
  if (caret < 0) caret = text.length;
  const [start, end] = by === "sentence" ? sentenceAt(text, caret) : lineAt(text, caret);
  const range = document.createRange();
  if (start === end) return range;
  const find = (offset: number) => pieces.filter((piece) => piece.at <= offset).pop() ?? pieces[0];
  const [first, last] = [find(start), find(end)];
  range.setStart(first.node, Math.min(start - first.at, first.node.length));
  range.setEnd(last.node, Math.min(end - last.at, last.node.length));
  return range;
}

/** What lights up as one: a list item, or else a whole paragraph or heading. */
function $unitOf(node: LexicalNode): LexicalNode | null {
  return $findMatchingParent(node, $isListItemNode) ?? node.getTopLevelElement();
}

/** What is selected, or else the sentence the cursor is in. */
export function $chosenText(selection: RangeSelection): string {
  if (!selection.isCollapsed()) return selection.getTextContent();
  const { focus } = selection;
  const unit = $unitOf(focus.getNode());
  if (!unit) return "";
  let text = "";
  let caret = -1;
  for (const { node } of $dfs(unit)) {
    if ($isElementNode(node)) continue;
    if (node.getKey() === focus.key) caret = text.length + focus.offset;
    text += node.getTextContent();
  }
  return text.slice(...sentenceAt(text, caret < 0 ? text.length : caret));
}

/** Everything the selection touches. */
export function $selectedUnits(selection: RangeSelection): Set<NodeKey> {
  const nodes = selection.isCollapsed() ? [selection.focus.getNode()] : selection.getNodes();
  const keys = nodes.map((node) => $unitOf(node)?.getKey());
  return new Set(keys.filter((key) => key !== undefined));
}
