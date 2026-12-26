import { Headphones, PanelLeft, Search, Settings2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SaveStatus } from "../lib/session";
import { showKeys } from "../lib/keys";
import { cn } from "../lib/utils";
import { IconButton } from "./ui";

interface TopBarProps {
  name: string | null;
  status: SaveStatus;
  /** Unsaved work needs no mention when it is about to be saved anyway. */
  autoSave: boolean;
  musicOn: boolean;
  onRename: (name: string) => Promise<boolean>;
  /** Naming is over; back to the text. */
  onNamed: () => void;
  onLibrary: () => void;
  onPalette: () => void;
  onMusic: () => void;
  onSettings: () => void;
}

const STATUS = { saved: "Saved", unsaved: "Not saved yet", error: "Couldn't be saved" };

export default function TopBar(props: TopBarProps) {
  const { status, autoSave } = props;
  const isBlank = props.name === null && status === "saved";
  return (
    <header data-tauri-drag-region className="bar no-print grid grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-4 px-3.5 pt-2.5 pb-2">
      <div data-tauri-drag-region className="beside-buttons flex gap-1" data-panel-toggle>
        <IconButton label={`Notes (${showKeys("mod+\\")})`} icon={PanelLeft} onClick={props.onLibrary} />
      </div>
      <div data-tauri-drag-region className="relative flex items-center justify-center">
        <Title name={props.name} onRename={props.onRename} onNamed={props.onNamed} />
        <span role="status" className="sr-only">
          {!isBlank && STATUS[status]}
        </span>
        <span
          title={STATUS[status]}
          className={cn(
            "absolute left-full ml-1 size-1.5 rounded-full transition-opacity duration-500",
            status === "error" ? "bg-bad" : "bg-accent",
            (status === "saved" || (status === "unsaved" && autoSave)) && "opacity-0",
          )}
        />
      </div>
      <div data-tauri-drag-region className="flex justify-end gap-1" data-panel-toggle>
        <IconButton label={`Search and commands (${showKeys("mod+k")})`} icon={Search} onClick={props.onPalette} />
        <IconButton label="Music" icon={Headphones} active={props.musicOn} onClick={props.onMusic} />
        <IconButton label={`Settings (${showKeys("mod+,")})`} icon={Settings2} onClick={props.onSettings} />
      </div>
    </header>
  );
}

function Title({ name, onRename, onNamed }: Pick<TopBarProps, "name" | "onRename" | "onNamed">) {
  const [value, setValue] = useState(name ?? "");
  const input = useRef<HTMLInputElement>(null);
  const reverting = useRef(false);

  useEffect(() => setValue(name ?? ""), [name]);

  const commit = async () => {
    const wanted = value.trim();
    if (reverting.current || !wanted || wanted === name || !(await onRename(wanted))) setValue(name ?? "");
    reverting.current = false;
  };

  return (
    <input
      ref={input}
      id="note-title"
      aria-label="Note name"
      title="Rename. Use a slash to put the note in a folder: ideas/My note"
      placeholder="Untitled"
      spellCheck={false}
      autoComplete="off"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Escape") reverting.current = true;
        if (e.key === "Escape" || e.key === "Enter") {
          e.preventDefault();
          input.current?.blur();
          onNamed();
        }
      }}
      className="field-sizing-content max-w-[45vw] min-w-20 truncate rounded-md bg-transparent px-1.5 py-0.5 text-center text-[13px] font-medium outline-none hover:bg-hover focus:bg-hover placeholder:font-normal placeholder:text-muted"
    />
  );
}
