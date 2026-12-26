import { AlignVerticalJustifyCenter, Clapperboard, Focus, History, Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { countWords, readingTime } from "../lib/stats";
import { showKeys } from "../lib/keys";
import { cn } from "../lib/utils";
import { IconButton } from "./ui";

interface StatusBarProps {
  words: number;
  today: number;
  goal: number;
  sprint: { running: boolean; seconds: number; toggle: () => void; adjust: (change: number) => void };
  focusing: boolean;
  typewriter: boolean;
  onStats: () => void;
  onHistory: () => void;
  /** Null while writing is not being remembered. */
  onReplay: (() => void) | null;
  onFocusMode: () => void;
  onTypewriter: () => void;
}

const plural = (n: number) => `${n.toLocaleString()} ${n === 1 ? "word" : "words"}`;

export default function StatusBar(props: StatusBarProps) {
  const { words, today, goal, sprint } = props;
  const selected = useSelectedWords();
  const time = `${Math.floor(sprint.seconds / 60)}:${String(sprint.seconds % 60).padStart(2, "0")}`;

  return (
    <footer className="bar no-print flex items-center justify-between gap-4 px-3.5 pt-1 pb-2.5 text-xs text-muted">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={props.onStats}
          title={`Today: ${today.toLocaleString()} of ${plural(goal)}. Click for your writing days.`}
          className="flex items-center gap-2 rounded-lg px-2 py-1 tabular-nums hover:bg-hover hover:text-ink"
        >
          <GoalRing progress={Math.min(1, today / goal)} />
          {selected ? `${selected.toLocaleString()} of ${plural(words)}` : plural(words)}
        </button>
        {words > 0 && <span className="hidden sm:inline">{readingTime(words)} read</span>}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={sprint.toggle}
          onWheel={(e) => !sprint.running && sprint.adjust(e.deltaY < 0 ? 1 : -1)}
          onKeyDown={(e) => {
            if (sprint.running || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
            e.preventDefault();
            sprint.adjust(e.key === "ArrowUp" ? 1 : -1);
          }}
          title={sprint.running ? "Stop the timer" : "Start a writing sprint. Scroll or use the arrow keys to change the time."}
          className={cn(
            "mr-1 flex items-center gap-1.5 rounded-lg px-2 py-1 tabular-nums hover:bg-hover hover:text-ink",
            sprint.running && "text-accent hover:text-accent",
          )}
        >
          {sprint.running ? <Square size={11} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
          {time}
        </button>
        <IconButton label={props.focusing ? `Leave focus mode (${showKeys("escape")})` : `Focus mode (${showKeys("mod+shift+f")})`} icon={Focus} active={props.focusing} onClick={props.onFocusMode} size={16} />
        <IconButton label={`Typewriter mode (${showKeys("mod+shift+t")})`} icon={AlignVerticalJustifyCenter} active={props.typewriter} onClick={props.onTypewriter} size={16} />
        {props.onReplay && <IconButton label="Watch this note write itself" icon={Clapperboard} onClick={props.onReplay} size={16} />}
        <IconButton label={`Earlier versions (${showKeys("mod+shift+h")})`} icon={History} onClick={props.onHistory} size={16} />
      </div>
    </footer>
  );
}

function GoalRing({ progress }: { progress: number }) {
  const length = 2 * Math.PI * 6;
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="-rotate-90">
      <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2.5" className="stroke-line" />
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={`${progress * length} ${length}`}
        className={cn("transition-all duration-500", progress >= 1 ? "stroke-good" : "stroke-accent", !progress && "opacity-0")}
      />
    </svg>
  );
}

function useSelectedWords(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const selection = window.getSelection();
        const inNote = selection?.anchorNode?.parentElement?.closest(".writing");
        setCount(selection && inNote && !selection.isCollapsed ? countWords(selection.toString()) : 0);
      }, 120);
    };
    document.addEventListener("selectionchange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", update);
    };
  }, []);
  return count;
}
