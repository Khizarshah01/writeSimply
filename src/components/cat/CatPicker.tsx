import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { COATS, POSES, drawCat, type CoatId } from "./rig";

const NO_STEPS = [[0, 0], [0, 0], [0, 0], [0, 0]] as const;

interface CatPickerProps {
  value: CoatId | null;
  onChange: (coat: CoatId | null, button: HTMLElement) => void;
}

/** No cat, or one of these. */
export default function CatPicker({ value, onChange }: CatPickerProps) {
  return (
    <div role="group" aria-label="Cat" className="grid grid-cols-5 gap-1.5">
      <Tile label="None" pressed={value === null} onClick={(button) => onChange(null, button)}>
        {() => (
          <span aria-hidden className="grid h-14 place-items-center">
            <span className="size-6 rounded-full border-2 border-current opacity-50 [background:linear-gradient(to_top_right,transparent_45%,currentColor_45%,currentColor_55%,transparent_55%)]" />
          </span>
        )}
      </Tile>
      {(Object.keys(COATS) as CoatId[]).map((coat) => (
        <Tile key={coat} label={COATS[coat].label} pressed={value === coat} onClick={(button) => onChange(coat, button)}>
          {(noticed) => <Portrait coat={coat} waving={noticed} />}
        </Tile>
      ))}
    </div>
  );
}

interface TileProps {
  label: string;
  pressed: boolean;
  onClick: (button: HTMLElement) => void;
  children: (noticed: boolean) => React.ReactNode;
}

function Tile({ label, pressed, onClick, children }: TileProps) {
  const [noticed, setNoticed] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={(e) => onClick(e.currentTarget)}
      onPointerEnter={() => setNoticed(true)}
      onPointerLeave={() => setNoticed(false)}
      onFocus={() => setNoticed(true)}
      onBlur={() => setNoticed(false)}
      className={cn(
        "rounded-xl border-2 border-transparent bg-hover pt-0.5 pb-1 text-xs transition-colors",
        pressed ? "border-accent font-medium" : "text-muted hover:text-ink",
      )}
    >
      {children(noticed)}
      {label}
    </button>
  );
}

/** A small sitting cat that lifts a paw when noticed. */
function Portrait({ coat, waving }: { coat: CoatId; waving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current!;
    const ratio = devicePixelRatio;
    [element.width, element.height] = [48 * ratio, 56 * ratio];
    const ctx = element.getContext("2d")!;
    ctx.scale(ratio * 0.72, ratio * 0.72);
    ctx.translate(34, 70);
    drawCat(
      ctx,
      { pose: waving ? POSES.rightPaw : POSES.sit, heading: Math.PI / 2 + 0.35, sway: 0, steps: NO_STEPS, lookX: -0.4, lookY: 0 },
      coat,
    );
  }, [coat, waving]);
  return <canvas ref={canvas} aria-hidden style={{ width: 48, height: 56 }} className="mx-auto" />;
}
