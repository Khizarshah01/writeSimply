import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconButton } from "../ui";
import { refocus, scrollerOf } from "./dom";
import { $findMatches, $select, countIn, toRange, type Match } from "./find";

export default function FindBar({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState(initial);
  const [replacement, setReplacement] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const current = matches.length ? Math.min(index, matches.length - 1) : -1;

  useEffect(() => input.current?.select(), []);

  useEffect(() => {
    const search = () => setMatches(editor.getEditorState().read(() => $findMatches(query)));
    search();
    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) search();
    });
  }, [editor, query]);

  // Matches are painted over the text rather than selected, so that typing in
  // the search field never moves the cursor. Older systems skip the painting.
  useEffect(() => {
    if (!("highlights" in CSS)) return;
    const ranges = matches.map((match) => toRange(editor, match));
    const paint = (name: string, which: (Range | null)[]) =>
      CSS.highlights.set(name, new Highlight(...which.filter((range) => range !== null)));
    paint("found", ranges.filter((_, i) => i !== current));
    paint("found-current", ranges.slice(current, current + 1));
    return () => {
      CSS.highlights.delete("found");
      CSS.highlights.delete("found-current");
    };
  }, [editor, matches, current]);

  useEffect(() => {
    const root = editor.getRootElement();
    const range = matches[current] && toRange(editor, matches[current]);
    if (!root || !range) return;
    const page = scrollerOf(root);
    const frame = page.getBoundingClientRect();
    const rect = range.getBoundingClientRect();
    if (rect.top < frame.top + 70 || rect.bottom > frame.bottom - 40) {
      page.scrollBy({ top: rect.top - frame.top - frame.height / 2 });
    }
  }, [editor, matches, current]);

  const go = (step: number) => {
    if (matches.length) setIndex((current + step + matches.length) % matches.length);
  };

  const replace = () => {
    if (current < 0) return;
    editor.update(() => void $select(matches[current]).insertText(replacement), { discrete: true });
    // Step over the new text, which may itself contain what is searched for.
    setIndex(current + countIn(replacement, query));
  };

  const replaceAll = () =>
    // Back to front, so earlier positions stay valid.
    editor.update(() => {
      for (const match of [...matches].reverse()) $select(match).insertText(replacement);
    });

  const close = useCallback(() => {
    editor.update(() => void (matches[current] && $select(matches[current])));
    onClose();
    refocus(editor);
  }, [editor, matches, current, onClose]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };

  const field = "w-full rounded-md bg-hover px-2.5 py-1 outline-none focus:ring-1 focus:ring-accent placeholder:text-muted";
  const action = "rounded-md px-2 py-1 text-muted hover:bg-hover hover:text-ink disabled:opacity-40";

  return (
    <div
      role="search"
      aria-label="Find in note"
      onKeyDown={onKeyDown}
      className="surface no-print fixed top-16 right-5 z-30 grid w-96 max-w-[calc(100vw-2.5rem)] animate-in grid-cols-[1fr_auto] gap-1.5 rounded-xl p-2.5 text-sm fade-in slide-in-from-top-2"
    >
      <div className="relative">
        <input
          ref={input}
          autoFocus
          aria-label="Find"
          placeholder="Find"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => e.key === "Enter" && go(e.shiftKey ? -1 : 1)}
          className={`${field} pr-16`}
        />
        <span role="status" className="pointer-events-none absolute inset-y-0 right-2.5 grid place-items-center text-xs text-muted tabular-nums">
          {query && (matches.length ? `${current + 1} of ${matches.length}` : "None")}
        </span>
      </div>
      <div className="flex">
        <IconButton label="Previous match" icon={ChevronUp} onClick={() => go(-1)} disabled={!matches.length} />
        <IconButton label="Next match" icon={ChevronDown} onClick={() => go(1)} disabled={!matches.length} />
        <IconButton label="Close" icon={X} onClick={close} />
      </div>
      <input
        aria-label="Replace with"
        placeholder="Replace with"
        value={replacement}
        onChange={(e) => setReplacement(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && replace()}
        className={field}
      />
      <div className="flex">
        <button type="button" className={action} onClick={replace} disabled={!matches.length}>
          Replace
        </button>
        <button type="button" className={action} onClick={replaceAll} disabled={!matches.length}>
          All
        </button>
      </div>
    </div>
  );
}
