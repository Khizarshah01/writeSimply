import { CodeNode } from "@lexical/code";
import { $generateHtmlFromNodes } from "@lexical/html";
import { AutoLinkNode, LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  CHECK_LIST,
  TRANSFORMERS,
  type ElementTransformer,
} from "@lexical/markdown";
import {
  $createHorizontalRuleNode,
  $isHorizontalRuleNode,
  HorizontalRuleNode,
} from "@lexical/react/LexicalHorizontalRuleNode";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { $getRoot, createEditor, type EditorState, type Klass, type LexicalEditor, type LexicalNode } from "lexical";

export const NODES: Klass<LexicalNode>[] = [
  HeadingNode,
  QuoteNode,
  ListNode,
  ListItemNode,
  CodeNode,
  LinkNode,
  AutoLinkNode,
  HorizontalRuleNode,
];

const HORIZONTAL_RULE: ElementTransformer = {
  dependencies: [HorizontalRuleNode],
  export: (node) => ($isHorizontalRuleNode(node) ? "---" : null),
  regExp: /^(---|\*\*\*|___)\s?$/,
  replace: (parent, _children, _match, isImport) => {
    const rule = $createHorizontalRuleNode();
    if (isImport || parent.getNextSibling() !== null) parent.replace(rule);
    else parent.insertBefore(rule);
    rule.selectNext();
  },
  type: "element",
};

export const MARKDOWN = [HORIZONTAL_RULE, CHECK_LIST, ...TRANSFORMERS];

const textNode = (text: string) => ({
  type: "text",
  version: 1,
  text,
  detail: 0,
  format: 0,
  mode: "normal",
  style: "",
});

const paragraph = (text: string) => ({
  type: "paragraph",
  version: 1,
  direction: null,
  format: "",
  indent: 0,
  textFormat: 0,
  textStyle: "",
  children: text
    .split("\n")
    .flatMap((line, i) => [
      ...(i > 0 ? [{ type: "linebreak", version: 1 }] : []),
      ...(line ? [textNode(line)] : []),
    ]),
});

/**
 * Builds a document from plain text. The editor puts a blank line between
 * paragraphs when it produces plain text, so this is the exact reverse.
 */
export function textToContent(text: string): string {
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n\n").map(paragraph);
  return JSON.stringify({
    root: { type: "root", version: 1, direction: null, format: "", indent: 0, children: paragraphs },
  });
}

export const EMPTY_CONTENT = textToContent("");

const scratchEditor = () =>
  createEditor({
    nodes: NODES,
    onError: (error) => {
      throw error;
    },
  });

/** The formatted document if it can be opened, otherwise one made from its text. */
export function usableContent(content: string | undefined, text: string): string {
  if (content) {
    try {
      if (!scratchEditor().parseEditorState(content).isEmpty()) return content;
    } catch (error) {
      console.error("Formatting could not be read, falling back to plain text:", error);
    }
  }
  return textToContent(text);
}

export function fromMarkdown(markdown: string): { content: string; text: string } {
  const state = scratchEditor().parseEditorState(EMPTY_CONTENT, () =>
    $convertFromMarkdownString(markdown, MARKDOWN),
  );
  return { content: JSON.stringify(state.toJSON()), text: stateToText(state) };
}

export function stateToText(state: EditorState): string {
  return state.read(() => $getRoot().getTextContent());
}

export function stateToMarkdown(state: EditorState): string {
  return state.read(() => $convertToMarkdownString(MARKDOWN));
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A complete web page that reads well on its own. */
export function editorToHtml(editor: LexicalEditor, title: string): string {
  const raw = editor.read(() => $generateHtmlFromNodes(editor));
  const page = new DOMParser().parseFromString(raw, "text/html");
  for (const item of page.body.querySelectorAll('li[role="checkbox"]')) {
    item.prepend(item.getAttribute("aria-checked") === "true" ? "☑ " : "☐ ");
    item.parentElement!.style.listStyle = "none";
  }
  for (const element of page.body.querySelectorAll("*")) {
    for (const name of element.getAttributeNames()) {
      if (!["href", "style", "start"].includes(name)) element.removeAttribute(name);
    }
    if (element.getAttribute("style") === "white-space: pre-wrap;") element.removeAttribute("style");
  }
  for (const span of page.body.querySelectorAll("span:not([style])")) span.replaceWith(...span.childNodes);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body { max-width: 40rem; margin: 4rem auto; padding: 0 1.25rem; font: 1.125rem/1.7 Charter, Georgia, serif; color: #222; background: #fdfcfb; }
h1, h2, h3 { line-height: 1.25; margin: 2em 0 .6em; }
blockquote { margin: 1.5em 0; padding-left: 1.1em; border-left: 3px solid #f04e23; color: #555; }
code, pre { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .9em; background: #f1efec; border-radius: 4px; }
code { padding: .1em .3em; } pre { padding: 1em; overflow-x: auto; }
hr { border: 0; border-top: 1px solid #ddd; margin: 2.5em 0; }
@media (prefers-color-scheme: dark) { body { color: #eee; background: #1a1a1a; } blockquote { color: #aaa; } code, pre { background: #2a2a2a; } }
</style>
</head>
<body>
${page.body.innerHTML}
</body>
</html>
`;
}
