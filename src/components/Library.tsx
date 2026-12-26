import {
  ChevronRight,
  FileInput,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { useLibrary } from "../hooks/useLibrary";
import { baseName, buildTree, filterTree, parentPath, type TreeItem } from "../lib/tree";
import { cn } from "../lib/utils";
import { IconButton, Panel } from "./ui";

interface LibraryProps {
  library: ReturnType<typeof useLibrary>;
  current: string | null;
  onOpen: (name: string) => void;
  onClose: () => void;
}

/** What is being named: a new item in `parent`, or an existing one. */
type Naming = { parent: string; isFolder: boolean } | { path: string };

export default function Library({ library, current, onOpen, onClose }: LibraryProps) {
  const { entries, trash } = library;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(() => new Set(current ? ancestors(current) : []));
  const [naming, setNaming] = useState<Naming | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const tree = useMemo(() => buildTree(entries), [entries]);
  const shown = useMemo(() => filterTree(tree, query), [tree, query]);

  useEffect(() => {
    if (current) setOpen((folders) => new Set([...folders, ...ancestors(current)]));
  }, [current]);

  const toggle = (path: string) =>
    setOpen((folders) => {
      const next = new Set(folders);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const startNew = (parent: string, isFolder: boolean) => {
    setQuery("");
    if (parent) setOpen((folders) => new Set([...folders, parent]));
    setNaming({ parent, isFolder });
  };

  const newField = (parent: string, depth: number) =>
    naming && "parent" in naming && naming.parent === parent ? (
      <NameField
        depth={depth}
        placeholder={naming.isFolder ? "Folder name" : "Note name"}
        onCancel={() => setNaming(null)}
        onSubmit={async (name) => {
          if (await library.create(join(parent, name), naming.isFolder)) setNaming(null);
        }}
      />
    ) : null;

  const row = (item: TreeItem, depth: number) => {
    if (naming && "path" in naming && naming.path === item.path) {
      return (
        <NameField
          key={item.path}
          depth={depth}
          initial={item.name}
          onCancel={() => setNaming(null)}
          onSubmit={async (name) => {
            const target = join(parentPath(item.path), name);
            if (target === item.path || (await library.rename(item.path, target, item.isFolder))) setNaming(null);
          }}
        />
      );
    }
    const isOpen = item.isFolder && (open.has(item.path) || !!query.trim());
    const isCurrent = !item.isFolder && item.path === current;
    return (
      <li key={item.path}>
        <div className={cn("group flex items-center rounded-lg pr-1 hover:bg-hover", isCurrent && "bg-hover")}>
          <button
            type="button"
            aria-expanded={item.isFolder ? isOpen : undefined}
            aria-current={isCurrent || undefined}
            onClick={() => (item.isFolder ? toggle(item.path) : onOpen(item.path))}
            style={{ paddingLeft: 8 + depth * 16 }}
            className={cn("flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left", isCurrent && "font-medium")}
          >
            {item.isFolder ? (
              <ChevronRight size={14} className={cn("shrink-0 text-muted transition-transform", isOpen && "rotate-90")} />
            ) : (
              <FileText size={14} className={cn("shrink-0", isCurrent ? "text-accent" : "text-muted")} />
            )}
            <span className="truncate">{item.name}</span>
          </button>
          <span className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
            {item.isFolder && <IconButton size={14} label={`New note in ${item.name}`} icon={FilePlus2} onClick={() => startNew(item.path, false)} />}
            <IconButton size={14} label={`Rename ${item.name}`} icon={Pencil} onClick={() => setNaming({ path: item.path })} />
            <IconButton size={14} label={`Delete ${item.name}`} icon={Trash2} onClick={() => void library.remove(item.path, item.isFolder)} />
          </span>
        </div>
        {isOpen && (
          <ul>
            {newField(item.path, depth + 1)}
            {item.children.map((child) => row(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <Panel label="Notes" side="left" onClose={onClose}>
      <header className="flex items-center gap-0.5 px-3 pt-3 pb-2">
        <h2 className="flex-1 pl-1.5 text-base font-semibold">Notes</h2>
        <IconButton label="New note" icon={FilePlus2} onClick={() => startNew("", false)} />
        <IconButton label="New folder" icon={FolderPlus} onClick={() => startNew("", true)} />
        <IconButton label="Import a Markdown or text file" icon={FileInput} onClick={() => void library.importFile()} />
        <IconButton label="Show the notes folder" icon={FolderOpen} onClick={() => void library.reveal()} />
        <IconButton label="Close" icon={X} onClick={onClose} />
      </header>
      <div className="px-3 pb-2">
        <input
          type="search"
          aria-label="Filter by name"
          placeholder="Filter by name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full rounded-lg bg-hover px-3 py-1.5 outline-none focus:ring-1 focus:ring-accent placeholder:text-muted"
        />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {newField("", 0)}
        {shown.map((item) => row(item, 0))}
        {!shown.length && !naming && (
          <li className="px-3 py-8 text-center text-muted">
            {query ? "Nothing has that name" : "Your notes will appear here"}
          </li>
        )}
      </ul>
      {trash.length > 0 && (
        <section className="border-t border-line p-2">
          <button
            type="button"
            aria-expanded={showTrash}
            onClick={() => setShowTrash(!showTrash)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-muted hover:bg-hover hover:text-ink"
          >
            <ChevronRight size={14} className={cn("transition-transform", showTrash && "rotate-90")} />
            Recently deleted
            <span className="ml-auto text-xs tabular-nums">{trash.length}</span>
          </button>
          {showTrash && (
            <>
              <ul className="max-h-44 overflow-y-auto">
                {trash.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 py-0.5 pr-1 pl-8">
                    <span className="min-w-0 flex-1 truncate" title={item.name}>
                      {baseName(item.name)}
                      {item.is_folder && <span className="text-muted"> (folder)</span>}
                    </span>
                    <IconButton size={14} label={`Put ${baseName(item.name)} back`} icon={RotateCcw} onClick={() => void library.restore(item)} />
                  </li>
                ))}
              </ul>
              <p className="px-2 pt-1 text-xs text-muted">Removed for good after 30 days.</p>
            </>
          )}
        </section>
      )}
    </Panel>
  );
}

interface NameFieldProps {
  depth: number;
  initial?: string;
  placeholder?: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

function NameField({ depth, initial = "", placeholder, onSubmit, onCancel }: NameFieldProps) {
  const [name, setName] = useState(initial);
  return (
    <li style={{ paddingLeft: 8 + depth * 16 }} className="py-0.5 pr-1">
      <input
        autoFocus
        aria-label={placeholder ?? "New name"}
        placeholder={placeholder}
        value={name}
        spellCheck={false}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setName(e.target.value)}
        onBlur={onCancel}
        onKeyDown={(e) => {
          if (e.key === "Enter" && name.trim()) onSubmit(name.trim());
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          }
        }}
        className="w-full rounded-md bg-hover px-2 py-1 outline-none ring-1 ring-accent placeholder:text-muted"
      />
    </li>
  );
}

const join = (parent: string, name: string) => (parent ? `${parent}/${name}` : name);

function ancestors(path: string): string[] {
  const parent = parentPath(path);
  return parent ? [...ancestors(parent), parent] : [];
}
