import { createEditor } from "lexical";
import { describe, expect, it, vi } from "vitest";
import { NODES, fromMarkdown, stateToMarkdown, stateToText, textToContent, usableContent } from "./document";

const open = (content: string) => createEditor({ nodes: NODES }).parseEditorState(content);

describe("plain text", () => {
  it.each(["", "one line", "one\n\ntwo", "a\nb\n\nc", "a\n\n\n\nb", "  indented\n\n\n"])(
    "survives a round trip: %j",
    (text) => expect(stateToText(open(textToContent(text)))).toBe(text),
  );

  it("accepts Windows line endings", () => {
    expect(stateToText(open(textToContent("a\r\n\r\nb")))).toBe("a\n\nb");
  });
});

describe("Markdown", () => {
  it("survives a round trip", () => {
    const markdown = [
      "# Title",
      "Some **bold**, *italic*, ~~gone~~ and `code`.",
      "> A quote",
      "- one\n- two",
      "1. first\n2. second",
      "- [x] done\n- [ ] to do",
      "---",
      "[a link](https://example.com)",
      "```\nlet x = 1;\n```",
    ].join("\n\n");
    expect(stateToMarkdown(open(fromMarkdown(markdown).content))).toBe(markdown);
  });
});

describe("damaged formatting", () => {
  it("falls back to the plain text", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const content of ["not json", '{"root":{"type":"root","children":[{"type":"unheard-of"}]}}', undefined]) {
      expect(stateToText(open(usableContent(content, "still here")))).toBe("still here");
    }
  });

  it("leaves good formatting alone", () => {
    const { content } = fromMarkdown("**bold**");
    expect(usableContent(content, "bold")).toBe(content);
  });
});
