import { useMemo, useState } from "react";
import { dayKey, daysBefore, streak, summarize, type DayLog } from "../lib/stats";
import { Dialog, DialogHeader } from "./ui";

interface StatsViewProps {
  log: DayLog;
  goal: number;
  onGoal: (goal: number) => void;
  onClose: () => void;
}

const WEEKS = 26;
const CELL = 14;
const GAP = 3;
/** Shares of the accent colour for a third, two thirds, nearly all and all of the goal. */
const TIERS = [45, 63, 81, 100];

const tier = (words: number, goal: number) =>
  words <= 0 ? -1 : words >= goal ? 3 : Math.min(2, Math.floor((words / goal) * 3));
const fill = (level: number) =>
  level < 0 ? "var(--hover)" : `color-mix(in srgb, var(--accent) ${TIERS[level]}%, var(--panel))`;

const longDay = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};
const inWords = (n: number) => `${n.toLocaleString()} ${n === 1 ? "word" : "words"}`;

export default function StatsView({ log, goal, onGoal, onClose }: StatsViewProps) {
  const [hovered, setHovered] = useState<{ day: string; x: number; y: number } | null>(null);
  const today = new Date();
  const todayKey = dayKey(today);
  const written = log[todayKey] ?? 0;
  const { total, activeDays, best } = useMemo(() => summarize(log), [log]);
  const days = streak(log, today);

  const { cells, months } = useMemo(() => {
    const now = new Date();
    const count = (WEEKS - 1) * 7 + now.getDay() + 1;
    const cells = Array.from({ length: count }, (_, i) => {
      const date = daysBefore(now, count - 1 - i);
      return { day: dayKey(date), date, x: Math.floor(i / 7) * (CELL + GAP), y: (i % 7) * (CELL + GAP) };
    });
    const months = cells.filter(({ date }, i) => date.getDate() === 1 && i < count - 14);
    return { cells, months };
  }, [todayKey]);

  const width = WEEKS * (CELL + GAP) - GAP;
  const height = 7 * (CELL + GAP) - GAP;

  return (
    <Dialog label="Writing days" onClose={onClose} className="w-[34rem] overflow-y-auto">
      <DialogHeader title="Writing days" onClose={onClose} />
      <div className="space-y-7 p-6">
        <section>
          <div className="flex items-baseline justify-between gap-4">
            <p>
              <span className="text-4xl font-semibold">{written.toLocaleString()}</span>
              <span className="ml-2 text-muted">{written === 1 ? "word" : "words"} today</span>
            </p>
            <label className="flex items-center gap-2 text-sm text-muted">
              Daily goal
              <input
                type="number"
                min={50}
                max={20000}
                step={50}
                defaultValue={goal}
                onChange={(e) => {
                  const value = Math.round(Number(e.target.value));
                  if (value >= 1 && value <= 100000) onGoal(value);
                }}
                className="w-20 rounded-md bg-hover px-2 py-1 text-right text-ink tabular-nums outline-none focus:ring-1 focus:ring-accent"
              />
            </label>
          </div>
          <div
            role="meter"
            aria-label="Progress to today's goal"
            aria-valuemin={0}
            aria-valuemax={goal}
            aria-valuenow={Math.min(written, goal)}
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-accent/20"
          >
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.min(100, (written / goal) * 100)}%` }} />
          </div>
        </section>

        <dl className="grid grid-cols-3 gap-4">
          <Figure label="Current streak" value={`${days} ${days === 1 ? "day" : "days"}`} />
          <Figure label="Best day" value={best ? inWords(best.words) : "None yet"} detail={best ? longDay(best.day) : undefined} />
          <Figure label="In total" value={inWords(total)} detail={`over ${activeDays} ${activeDays === 1 ? "day" : "days"}`} />
        </dl>

        <section>
          <h3 className="mb-2 text-sm text-muted">Words per day, last six months</h3>
          <div className="relative" onPointerLeave={() => setHovered(null)}>
            <svg viewBox={`0 -18 ${width} ${height + 18}`} className="block w-full" aria-hidden>
              {months.map(({ day, date, x }) => (
                <text key={day} x={x} y={-7} fontSize={10} className="fill-muted">
                  {date.toLocaleDateString(undefined, { month: "short" })}
                </text>
              ))}
              {cells.map(({ day, x, y }) => (
                <g key={day} onPointerEnter={() => setHovered({ day, x, y })}>
                  <rect x={x - GAP / 2} y={y - GAP / 2} width={CELL + GAP} height={CELL + GAP} fill="transparent" />
                  <rect
                    x={x}
                    y={y}
                    width={CELL}
                    height={CELL}
                    rx={3}
                    fill={fill(tier(log[day] ?? 0, goal))}
                    className={day === todayKey || day === hovered?.day ? "stroke-ink" : undefined}
                    strokeWidth={1.2}
                  />
                </g>
              ))}
            </svg>
            {hovered && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-bg"
                style={{
                  left: `clamp(4.5rem, ${((hovered.x + CELL / 2) / width) * 100}%, calc(100% - 4.5rem))`,
                  top: `calc(${((hovered.y + 18) / (height + 18)) * 100}% - 4px)`,
                }}
              >
                <strong>{inWords(log[hovered.day] ?? 0)}</strong>, {longDay(hovered.day)}
              </div>
            )}
          </div>
          <div className="mt-3 flex items-center justify-end gap-1 text-xs text-muted" aria-hidden>
            <span className="mr-1">Nothing</span>
            {[-1, 0, 1, 2, 3].map((level) => (
              <span key={level} className="size-3 rounded-[3px]" style={{ background: fill(level) }} />
            ))}
            <span className="ml-1">Goal met</span>
          </div>
          <table className="sr-only">
            <caption>Words written per day</caption>
            <tbody>
              {cells.filter(({ day }) => log[day] > 0).map(({ day }) => (
                <tr key={day}>
                  <th scope="row">{longDay(day)}</th>
                  <td>{inWords(log[day])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Dialog>
  );
}

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
      {detail && <dd className="text-xs text-muted">{detail}</dd>}
    </div>
  );
}
