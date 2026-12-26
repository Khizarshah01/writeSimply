import { Check, Copy, Download } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import logoUrl from "../assets/writesimply.png";
import { fontFamily } from "../lib/appearance";
import { PAPERS, SHAPES, SITS, drawPicture, type PaperId, type PictureOptions } from "../lib/picture";
import { cn } from "../lib/utils";
import type { CoatId } from "./cat/rig";
import { Choice, Dialog, DialogHeader, Toggle } from "./ui";

const KEY = "picture";

function remembered(paper: PaperId): PictureOptions {
  const options: PictureOptions = { shape: "wide", paper, sit: "sit", name: "", signed: true };
  try {
    const last = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (SHAPES.some(({ id }) => id === last.shape)) options.shape = last.shape;
    if (PAPERS.some(({ id }) => id === last.paper)) options.paper = last.paper;
    if (SITS.some(({ id }) => id === last.sit)) options.sit = last.sit;
    if (typeof last.name === "string") options.name = last.name;
    if (typeof last.signed === "boolean") options.signed = last.signed;
  } catch {
    // Unreadable choices are no loss.
  }
  return options;
}

interface PictureViewProps {
  text: string;
  font: string;
  theme: string;
  coat: CoatId;
  /** Resolves to whether it was saved. */
  onSave: (picture: Blob) => Promise<boolean>;
  onError: (message: string) => void;
  onClose: () => void;
}

/** A sentence as a picture to share. What you see is what gets copied. */
export default function PictureView({ text, font, theme, coat, onSave, onError, onClose }: PictureViewProps) {
  const [options, setOptions] = useState(() => remembered(PAPERS.find(({ id }) => id === theme)?.id ?? "light"));
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [copied, setCopied] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const { width, height } = SHAPES.find(({ id }) => id === options.shape)!;

  useEffect(() => {
    const image = new Image();
    image.onload = () => setLogo(image);
    image.src = logoUrl;
    first.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const element = canvas.current!;
    [element.width, element.height] = [width, height];
    drawPicture(element.getContext("2d")!, text, fontFamily(font), coat, options, logo);
  }, [text, font, coat, options, logo, width, height]);

  const change = (part: Partial<PictureOptions>) => {
    const next = { ...options, ...part };
    setOptions(next);
    setCopied(false);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const picture = () =>
    new Promise<Blob>((resolve, reject) => canvas.current!.toBlob((blob) => (blob ? resolve(blob) : reject("the picture is empty")), "image/png"));

  const copy = async () => {
    try {
      // Safari only allows this within the click, so it gets the promise.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture() })]);
      setCopied(true);
    } catch (error) {
      console.error("Couldn't copy the picture:", error);
      onError("Couldn't copy the picture. Try saving it instead.");
    }
  };

  const save = async () => {
    if (await onSave(await picture())) onClose();
  };

  return (
    <Dialog label="Picture" onClose={onClose} className="w-[56rem]">
      <DialogHeader title="Share as a picture" onClose={onClose} />
      <div className="flex max-h-[calc(85vh-3.5rem)] flex-col gap-5 overflow-y-auto p-5 text-sm md:flex-row">
        <div className="grid min-h-48 min-w-0 flex-1 place-items-center">
          <canvas ref={canvas} role="img" aria-label={text} className="max-h-[62vh] max-w-full rounded-lg shadow-lg ring-1 ring-line" />
        </div>
        <div className="flex shrink-0 flex-col gap-4 md:w-60">
          <PaperChoice value={options.paper} onChange={(paper) => change({ paper })} />
          <Choice label="Shape" value={options.shape} options={SHAPES} onChange={(shape) => change({ shape })} />
          <Choice label="Cat" value={options.sit} options={SITS} onChange={(sit) => change({ sit })} />
          <input
            aria-label="Your name"
            placeholder="Your name or @handle"
            maxLength={40}
            value={options.name}
            onChange={(e) => change({ name: e.target.value })}
            className="rounded-lg bg-hover px-3 py-2 outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
          />
          <Toggle label="Signed “writeSimply”" checked={options.signed} onChange={() => change({ signed: !options.signed })} />
          <div className="mt-auto flex flex-col gap-2 pt-1">
            {"ClipboardItem" in window && "clipboard" in navigator && (
              <button ref={first} type="button" onClick={() => void copy()} className="flex items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 font-medium text-on-accent hover:opacity-90">
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Copied. Paste it anywhere" : "Copy picture"}
              </button>
            )}
            <button type="button" onClick={() => void save()} className="flex items-center justify-center gap-2 rounded-lg bg-hover px-3 py-2 font-medium hover:bg-line">
              <Download size={16} />
              Save as PNG
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export function PaperChoice({ value, onChange }: { value: PaperId; onChange: (id: PaperId) => void }) {
  return (
    <div role="group" aria-label="Paper" className="flex justify-between">
      {PAPERS.map(({ id, label, from, to }) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
          style={{ background: `linear-gradient(160deg, ${from}, ${to})` }}
          className={cn("size-9 rounded-full ring-1 ring-line transition-shadow hover:ring-muted", id === value && "ring-2 ring-accent hover:ring-accent")}
        />
      ))}
    </div>
  );
}
