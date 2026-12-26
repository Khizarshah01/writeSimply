import { Clapperboard, Download, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import logoUrl from "../assets/writesimply.png";
import { fontFamily } from "../lib/appearance";
import { FORMATS, Film, ROLES, type FilmOptions, type Look } from "../lib/film";
import { PAPERS, type PaperId } from "../lib/picture";
import { parseRecording, type Sitting } from "../lib/recorder";
import { tell } from "../lib/story";
import { canRecord, record } from "../lib/video";
import { PaperChoice } from "./PictureView";
import type { CoatId } from "./cat/rig";
import { Choice, Dialog, DialogHeader, Toggle } from "./ui";

const KEY = "replay";

interface Options extends FilmOptions {
  /** Shows what was deleted, too. */
  deleted: boolean;
}

function remembered(paper: PaperId): Options {
  const options: Options = { format: "wide", paper, role: "thief", facts: true, signed: true, deleted: false };
  try {
    const last = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (FORMATS.some(({ id }) => id === last.format)) options.format = last.format;
    if (PAPERS.some(({ id }) => id === last.paper)) options.paper = last.paper;
    if (ROLES.some(({ id }) => id === last.role)) options.role = last.role;
    for (const key of ["facts", "signed", "deleted"] as const) if (typeof last[key] === "boolean") options[key] = last[key];
  } catch {
    // Unreadable choices are no loss.
  }
  return options;
}

interface ReplayViewProps {
  text: string;
  font: string;
  theme: string;
  coat: CoatId;
  /** Whether writing is being remembered. */
  remembers: boolean;
  onRemember: () => void;
  load: () => Promise<string>;
  onForget: () => Promise<boolean>;
  /** Resolves to whether it was saved. */
  onSave: (video: Blob) => Promise<boolean>;
  onError: (message: string) => void;
  onClose: () => void;
}

/** The note writes itself again. What you see is what gets saved. */
export default function ReplayView(props: ReplayViewProps) {
  const { load, onError, onClose } = props;
  const [sittings, setSittings] = useState<Sitting[] | null>(null);
  useEffect(() => {
    load().then(
      (lines) => setSittings(parseRecording(lines)),
      (error) => {
        onError(`Couldn't open the recording: ${error}`);
        onClose();
      },
    );
  }, []);

  const hasWriting = sittings?.some(({ splices }) => splices.length > 0);
  return (
    <Dialog label="Replay" onClose={onClose} className={hasWriting ? "w-[60rem]" : "w-[30rem]"}>
      <DialogHeader title="Watch it write itself" onClose={onClose} />
      {sittings && (hasWriting ? <Screening {...props} sittings={sittings} /> : <Invitation {...props} />)}
    </Dialog>
  );
}

function Invitation({ remembers, onRemember, onClose }: ReplayViewProps) {
  return (
    <div className="flex flex-col items-center gap-3 px-8 py-9 text-center text-sm">
      <Clapperboard size={30} className="text-accent" />
      {remembers ? (
        <>
          <p className="text-base font-medium">Nothing to play back yet</p>
          <p className="text-muted">Write something in this note, then come back. Only what you write from now on can be shown.</p>
          <button type="button" autoFocus onClick={onClose} className="mt-2 rounded-lg bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90">
            Start writing
          </button>
        </>
      ) : (
        <>
          <p className="text-base font-medium">Turn your writing into a short film</p>
          <p className="text-muted">
            writeSimply can remember how your notes are written: every word, every pause, and everything you delete. It never leaves this computer, and you can make
            it forget a note at any time.
          </p>
          <button type="button" autoFocus onClick={onRemember} className="mt-2 rounded-lg bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90">
            Remember from now on
          </button>
          <p className="text-xs text-muted">You can switch it off again in Settings</p>
        </>
      )}
    </div>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function Screening({ text, font, theme, coat, sittings, onForget, onSave, onError, onClose }: ReplayViewProps & { sittings: Sitting[] }) {
  const [options, setOptions] = useState(() => remembered(PAPERS.find(({ id }) => id === theme)?.id ?? "light"));
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [time, setTime] = useState(0);
  /** How much of the video is done; null while none is being made. */
  const [progress, setProgress] = useState<number | null>(null);
  const [possible, setPossible] = useState(true);
  const [sure, setSure] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const work = useRef<AbortController | null>(null);
  const { width, height } = FORMATS.find(({ id }) => id === options.format)!;

  useEffect(() => {
    const image = new Image();
    image.onload = () => setLogo(image);
    image.src = logoUrl;
    return () => work.current?.abort();
  }, []);
  useEffect(() => void canRecord(width, height).then(setPossible), [width, height]);

  const story = useMemo(() => tell(sittings, text, options.deleted), [sittings, text, options.deleted]);
  const newFilm = useMemo(() => {
    const look: Look = { family: fontFamily(font), coat, logo };
    return () => new Film(story, text, options, look);
  }, [story, text, options, font, coat, logo]);
  const film = useRef<Film | null>(null);

  const show = () => {
    film.current!.draw(canvas.current!.getContext("2d")!);
    setTime(film.current!.time);
  };
  const goTo = (seconds: number) => {
    if (!film.current || seconds < film.current.time) film.current = newFilm();
    film.current.advance(seconds - film.current.time);
    show();
  };

  // Another look goes on where the last one was.
  useEffect(() => {
    const element = canvas.current!;
    [element.width, element.height] = [width, height];
    const { time } = film.current ?? { time: 0 };
    film.current = null;
    goTo(time);
  }, [newFilm, width, height]);

  useEffect(() => {
    if (!playing || progress !== null) return;
    let before = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      film.current!.advance(Math.min(0.1, Math.max(0, now - before) / 1000));
      before = now;
      show();
      if (film.current!.isOver) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, progress !== null, newFilm]);

  const change = (part: Partial<Options>) => {
    const next = { ...options, ...part };
    setOptions(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const toggle = () => {
    if (!playing && film.current?.isOver) goTo(0);
    setPlaying(!playing);
  };

  const save = async () => {
    if (work.current) return work.current.abort();
    const { signal } = (work.current = new AbortController());
    setProgress(0);
    try {
      const video = await record(newFilm(), width, height, setProgress, signal);
      if (video && (await onSave(video))) onClose();
    } catch (error) {
      console.error("Couldn't make the video:", error);
      onError(`Couldn't make the video: ${error instanceof Error ? error.message : error}`);
    }
    work.current = null;
    if (!signal.aborted || canvas.current) setProgress(null);
  };

  const forget = async () => {
    if (!sure) return setSure(true);
    if (await onForget()) onClose();
  };

  const busy = progress !== null;
  const length = Math.max(film.current?.seconds ?? 1, time);
  const isOver = !playing && !!film.current?.isOver;
  return (
    <div className="flex max-h-[calc(85vh-3.5rem)] flex-col gap-5 overflow-y-auto p-5 text-sm md:flex-row">
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-3">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Your note, writing itself"
          onClick={busy ? undefined : toggle}
          className="mx-auto max-h-[60vh] min-h-0 max-w-full rounded-lg shadow-lg ring-1 ring-line"
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            autoFocus
            disabled={busy}
            aria-label={playing ? "Pause" : isOver ? "Play again" : "Play"}
            onClick={toggle}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-hover hover:bg-line disabled:opacity-40"
          >
            {playing ? <Pause size={14} fill="currentColor" /> : isOver ? <RotateCcw size={14} /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
          </button>
          <input
            type="range"
            aria-label="Position"
            aria-valuetext={clock(time)}
            min={0}
            max={length}
            step={0.05}
            value={time}
            disabled={busy}
            onChange={(e) => {
              setPlaying(false);
              goTo(Number(e.target.value));
            }}
            className="h-1 min-w-0 flex-1 accent-accent"
          />
          <span className="w-20 text-right text-xs text-muted tabular-nums">
            {clock(time)} / {clock(length)}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-4 md:w-64">
        <fieldset disabled={busy} className="contents">
          <PaperChoice value={options.paper} onChange={(paper) => change({ paper })} />
          <Choice label="Shape" value={options.format} options={FORMATS} onChange={(format) => change({ format })} />
          <Choice label="Cat" value={options.role} options={ROLES} onChange={(role) => change({ role })} />
          <div>
            <Toggle
              label="Show what I deleted"
              hint={options.deleted ? "Anyone who watches can read it" : "Left out, as if never written"}
              checked={options.deleted}
              onChange={() => change({ deleted: !options.deleted })}
            />
            <Toggle label="Time and words" checked={options.facts} onChange={() => change({ facts: !options.facts })} />
            <Toggle label="Signed “writeSimply”" checked={options.signed} onChange={() => change({ signed: !options.signed })} />
          </div>
        </fieldset>
        <div className="mt-auto flex flex-col gap-2 pt-1">
          {possible ? (
            <button
              type="button"
              onClick={() => void save()}
              className="relative flex items-center justify-center gap-2 overflow-hidden rounded-lg bg-accent px-3 py-2 font-medium text-on-accent hover:opacity-90"
            >
              {busy && <span aria-hidden className="absolute inset-y-0 left-0 bg-black/20" style={{ width: `${progress * 100}%` }} />}
              <span className="relative flex items-center gap-2 tabular-nums">
                <Download size={16} />
                {busy ? `Filming ${Math.round(progress * 100)}%. Stop` : "Save as video"}
              </span>
            </button>
          ) : (
            <p className="rounded-lg bg-hover px-3 py-2 text-xs text-muted">You can watch it here, but this computer can't turn it into a video file.</p>
          )}
          <button type="button" disabled={busy} onClick={() => void forget()} onBlur={() => setSure(false)} className="rounded-lg px-3 py-1.5 text-xs text-muted hover:bg-hover hover:text-ink disabled:opacity-40">
            {sure ? "Delete this recording for good? Your note stays" : "Forget how this note was written"}
          </button>
        </div>
      </div>
    </div>
  );
}
