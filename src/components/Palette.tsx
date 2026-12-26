import { Check, CornerDownLeft, FileText, Hash, Search, Text } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Backend, Entry, SearchHit } from "../lib/backend";
import type { Command } from "../lib/commands";
import { rank } from "../lib/fuzzy";
import { showKeys } from "../lib/keys";
import { baseName, parentPath } from "../lib/tree";
import { cn } from "../lib/utils";
import { Dialog } from "./ui";

export interface Heading {
  key: string;
  text: string;
}

interface PaletteProps {
  backend: Backend;
  commands: Command[];
  entries: Entry[];
  headings: Heading[];
  onOpen: (name: string, find?: string) => void;
  onHeading: (key: string) => void;
  onClose: () => void;
}

interface Item {
  id: string;
  section: string;
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  run: () => void;
}

const SEARCH_DELAY = 120;

/** One field for everything: notes, their contents, headings and commands. */
export default function Palette({ backend, commands, entries, headings, onOpen, onHeading, onClose }: PaletteProps) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      const found = await backend.search(query).catch(() => []);
      if (!stale) setHits(found);
    }, SEARCH_DELAY);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [backend, query]);

  const items = useMemo<Item[]>(() => {
    const recent = entries.filter((e) => !e.is_folder).sort((a, b) => b.modified - a.modified);
    const notes = rank(query, recent, (e) => e.path).slice(0, query ? 8 : 5);
    const matching = rank(query, commands, (c) => `${c.title} ${c.group}`);
    return [
      ...notes.map((entry) => ({
        id: `note:${entry.path}`,
        section: query ? "Notes" : "Recent",
        icon: <FileText size={16} />,
        title: baseName(entry.path),
        detail: parentPath(entry.path),
        run: () => onOpen(entry.path),
      })),
      ...rank(query, headings, (h) => h.text)
        .slice(0, query ? 6 : 0)
        .map((heading) => ({
          id: `heading:${heading.key}`,
          section: "In this note",
          icon: <Hash size={16} />,
          title: heading.text,
          run: () => onHeading(heading.key),
        })),
      ...matching.slice(0, query ? 8 : undefined).map((command) => ({
        id: `command:${command.id}`,
        section: query ? "Commands" : command.group,
        icon: command.on ? <Check size={16} className="text-accent" /> : <CornerDownLeft size={16} className="opacity-0" />,
        title: command.title,
        detail: command.keys && <kbd className="font-sans">{showKeys(command.keys)}</kbd>,
        run: command.run,
      })),
      ...hits
        .filter((hit) => hit.count > 0)
        .map((hit) => ({
          id: `text:${hit.name}`,
          section: "Found in text",
          icon: <Text size={16} />,
          title: (
            <>
              {hit.before}
              <mark className="rounded-sm bg-accent/25 text-inherit">{hit.hit}</mark>
              {hit.after}
            </>
          ),
          detail: hit.count > 1 ? `${baseName(hit.name)}, ${hit.count} times` : baseName(hit.name),
          run: () => onOpen(hit.name, query.trim()),
        })),
    ];
  }, [query, entries, headings, commands, hits, onOpen, onHeading]);

  const selected = Math.min(index, items.length - 1);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, items]);

  const choose = (item?: Item) => {
    if (!item) return;
    // While it is open, nothing behind it can take the keyboard.
    flushSync(onClose);
    item.run();
  };

  return (
    <Dialog label="Search and commands" onClose={onClose} className="mt-[12vh] w-[38rem]">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={17} className="shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={items[selected] && `palette-${selected}`}
          aria-label="Search notes and commands"
          placeholder="Search notes, or type a command"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (step && items.length) {
              e.preventDefault();
              setIndex((selected + step + items.length) % items.length);
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              choose(items[selected]);
            }
          }}
          className="w-full bg-transparent py-3.5 outline-none placeholder:text-muted"
        />
      </div>
      <ul ref={list} id="palette-list" role="listbox" aria-label="Results" className="max-h-[52vh] overflow-y-auto p-2 text-sm">
        {items.map((item, i) => (
          <li key={item.id} role="presentation">
            {item.section !== items[i - 1]?.section && (
              <div className="px-2.5 pt-2.5 pb-1 text-xs font-medium text-muted">{item.section}</div>
            )}
            <div
              id={`palette-${i}`}
              role="option"
              aria-selected={i === selected}
              onMouseMove={() => i !== selected && setIndex(i)}
              onClick={() => choose(item)}
              className={cn("flex items-center gap-3 rounded-lg px-2.5 py-2", i === selected && "bg-hover")}
            >
              <span className="shrink-0 text-muted">{item.icon}</span>
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              {item.detail && <span className="max-w-[40%] shrink-0 truncate text-xs text-muted">{item.detail}</span>}
            </div>
          </li>
        ))}
        {!items.length && <li className="py-10 text-center text-muted">Nothing found for “{query}”</li>}
      </ul>
    </Dialog>
  );
}
