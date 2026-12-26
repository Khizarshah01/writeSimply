import { useEffect, useMemo, useState } from "react";
import type { Backend, Version, WritingFile } from "../lib/backend";
import { diffWords } from "../lib/diff";
import { countWords } from "../lib/stats";
import { cn } from "../lib/utils";
import { Choice, Dialog, DialogHeader } from "./ui";

interface HistoryViewProps {
  backend: Backend;
  name: string;
  /** The text in the editor right now. */
  current: string;
  onRestore: (version: WritingFile) => void;
  onClose: () => void;
}

export default function HistoryView({ backend, name, current, onRestore, onClose }: HistoryViewProps) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [version, setVersion] = useState<WritingFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"changes" | "text">("changes");

  useEffect(() => {
    backend
      .versions(name)
      .then((found) => {
        setVersions(found);
        setSelected(found[0]?.id ?? null);
      })
      .catch((reason) => setError(String(reason)));
  }, [backend, name]);

  useEffect(() => {
    if (!selected) return;
    let stale = false;
    setError(null);
    backend
      .loadVersion(name, selected)
      .then((file) => !stale && setVersion(file))
      .catch((reason) => !stale && setError(String(reason)));
    return () => {
      stale = true;
    };
  }, [backend, name, selected]);

  const changes = useMemo(() => (version ? diffWords(version.text, current) : []), [version, current]);
  const count = (type: string) =>
    changes.reduce((sum, change) => sum + (change.type === type ? countWords(change.text) : 0), 0);
  const [added, removed] = [count("added"), count("removed")];
  const isSame = !!version && changes.every((change) => change.type === "same");

  return (
    <Dialog label={`Earlier versions of ${name}`} onClose={onClose} className="flex h-[80vh] w-[60rem] flex-col">
      <DialogHeader title={`Earlier versions of ${name}`} onClose={onClose}>
        <div className="w-44">
          <Choice
            label="Show"
            value={view}
            options={[
              { id: "changes", label: "Changes" },
              { id: "text", label: "Text" },
            ]}
            onChange={setView}
          />
        </div>
      </DialogHeader>
      {versions?.length === 0 ? (
        <p className="m-auto max-w-sm p-8 text-center text-muted">
          No earlier versions yet. One is kept every time you save, every ten minutes while you write, and before any large deletion.
        </p>
      ) : (
        <div className="flex min-h-0 flex-1">
          <ul className="w-52 shrink-0 overflow-y-auto border-r border-line p-2 text-sm">
            {versions?.map(({ id, saved_at }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={id === selected}
                  onClick={() => setSelected(id)}
                  className={cn("w-full rounded-lg px-3 py-2 text-left hover:bg-hover", id === selected && "bg-hover font-medium")}
                >
                  {describeTime(saved_at)}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6 font-serif leading-relaxed whitespace-pre-wrap">
              {error && <p className="font-sans text-bad">{error}</p>}
              {view === "text" && version?.text}
              {view === "changes" &&
                changes.map((change, i) => {
                  if (change.type === "same") return <span key={i}>{change.text}</span>;
                  const Tag = change.type === "added" ? "ins" : "del";
                  return (
                    <Tag
                      key={i}
                      className={cn("rounded-sm", change.type === "added" ? "bg-good/15 text-good underline" : "bg-bad/15 text-bad line-through")}
                    >
                      {change.text}
                    </Tag>
                  );
                })}
            </div>
            <footer className="flex items-center gap-4 border-t border-line px-5 py-3 text-sm">
              <p className="flex-1 text-muted">
                {isSame ? (
                  "The same words as now"
                ) : (
                  <>
                    Since then: <span className="text-good">{added.toLocaleString()} added</span>,{" "}
                    <span className="text-bad">{removed.toLocaleString()} removed</span>
                  </>
                )}
              </p>
              <button
                type="button"
                disabled={!version}
                onClick={() => version && onRestore(version)}
                className="rounded-lg bg-accent px-4 py-1.5 font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
              >
                Restore this version
              </button>
            </footer>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function describeTime(ms: number): string {
  const date = new Date(ms);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (ms >= midnight) return `Today, ${time}`;
  if (ms >= midnight - 86_400_000) return `Yesterday, ${time}`;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: sameYear ? undefined : "numeric" });
  return `${day}, ${time}`;
}
