import { $createListItemNode, $createListNode } from "@lexical/list";
import { $createParagraphNode, $createTextNode, $getRoot, $getSelection, $isRangeSelection, $selectAll, createEditor } from "lexical";
import { describe, expect, it } from "vitest";
import { NODES } from "../../lib/document";
import { $chosenText, $selectedUnits, lineAt, sentenceAt } from "./focus";

describe("the sentence being written", () => {
  /** `|` marks the cursor. */
  const at = (marked: string) => {
    const offset = marked.indexOf("|");
    const text = marked.replace("|", "");
    return text.slice(...sentenceAt(text, offset));
  };

  it("is the one around the cursor", () => {
    expect(at("First one. Sec|ond one! Third?")).toBe("Second one!");
    expect(at("|First one. Second one!")).toBe("First one.");
    expect(at("First one. |Second one!")).toBe("Second one!");
  });

  it("stays lit until the next one begins", () => {
    expect(at("First one. Second.|")).toBe("Second.");
    expect(at("First one. Second. |")).toBe("Second.");
    expect(at("First one. Second. T|")).toBe("T");
  });

  it("does not end after a title or an abbreviation", () => {
    expect(at("He left. Mr. Smith st|ayed.")).toBe("Mr. Smith stayed.");
  });

  it("ends at a line break", () => {
    expect(at("a line\nanoth|er line")).toBe("another line");
  });

  it("copes with nothing", () => {
    expect(at("|")).toBe("");
  });
});

it("takes a line between line breaks for a paragraph", () => {
  const text = "one\ntwo\n\nfour";
  const at = (offset: number) => text.slice(...lineAt(text, offset));
  expect([0, 3, 4, 7, 8, 9, 13].map(at)).toEqual(["one", "one", "two", "two", "", "four", "four"]);
});

it("lights up every paragraph and list item in the selection", () => {
  const editor = createEditor({ nodes: NODES });
  const keys: string[] = [];
  let all: string[] = [];
  let one: string[] = [];
  editor.update(
    () => {
      const paragraph = $createParagraphNode().append($createTextNode("a"));
      const items = ["b", "c"].map((text) => $createListItemNode().append($createTextNode(text)));
      $getRoot().append(paragraph, $createListNode("bullet").append(...items));
      keys.push(paragraph.getKey(), ...items.map((item) => item.getKey()));
      const units = () => {
        const selection = $getSelection();
        return $isRangeSelection(selection) ? [...$selectedUnits(selection)] : [];
      };
      items[1].selectEnd();
      one = units();
      $selectAll();
      all = units();
    },
    { discrete: true },
  );
  expect(one).toEqual([keys[2]]);
  expect(keys.every((key) => all.includes(key))).toBe(true);
});

describe("what goes on a picture", () => {
  const chosen = (select: (text: ReturnType<typeof $createTextNode>) => void) => {
    const editor = createEditor({ nodes: NODES });
    let result = "";
    editor.update(
      () => {
        const [plain, bold] = [$createTextNode("It rained. The cat "), $createTextNode("slept on. Nobody minded.").setFormat("bold")];
        $getRoot().clear().append($createParagraphNode().append(plain, bold));
        select(bold);
        const selection = $getSelection();
        if ($isRangeSelection(selection)) result = $chosenText(selection);
      },
      { discrete: true },
    );
    return result;
  };

  it("is the sentence around the cursor, across formatting", () => {
    expect(chosen((bold) => bold.select(3, 3))).toBe("The cat slept on.");
    expect(chosen((bold) => bold.selectEnd())).toBe("Nobody minded.");
  });

  it("is the selection, if there is one", () => {
    expect(chosen((bold) => bold.select(0, 5))).toBe("slept");
  });
});
