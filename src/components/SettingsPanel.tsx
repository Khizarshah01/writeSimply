import { Minus, Plus, X } from "lucide-react";
import type { Preferences } from "../hooks/usePreferences";
import {
  FOCUS_ON,
  FONTS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  SURPRISE_FONTS,
  THEMES,
  WIDTHS,
  fontFamily,
  fontId,
  type ThemeId,
} from "../lib/appearance";
import { showKeys } from "../lib/keys";
import type { Style } from "../lib/session";
import { cn } from "../lib/utils";
import CatPicker from "./cat/CatPicker";
import type { CoatId } from "./cat/rig";
import { Choice, IconButton, Panel, Toggle } from "./ui";

interface SettingsPanelProps {
  preferences: Preferences;
  style: Style;
  onChange: (change: Partial<Preferences>) => void;
  onTheme: (theme: ThemeId, from: HTMLElement) => void;
  onStyle: (style: Partial<Style>) => void;
  onCat: (coat: CoatId | null, from: HTMLElement) => void;
  onClose: () => void;
}

export default function SettingsPanel({ preferences, style, onChange, onTheme, onStyle, onCat, onClose }: SettingsPanelProps) {
  const isOwnFont = !FONTS.some((font) => font.id === fontId(style.font));
  const surprise = () => {
    const others = SURPRISE_FONTS.filter((font) => font !== style.font);
    onStyle({ font: others[Math.floor(Math.random() * others.length)] });
  };

  return (
    <Panel label="Settings" side="right" onClose={onClose} className="bottom-auto max-h-[calc(100vh-1.5rem)]">
      <header className="flex items-center px-3 pt-3 pb-1">
        <h2 className="flex-1 pl-1.5 text-base font-semibold">Settings</h2>
        <IconButton label="Close" icon={X} onClick={onClose} />
      </header>
      <div className="space-y-5 overflow-y-auto px-4.5 pt-1 pb-5">
        <Section title="Theme">
          <ThemePicker value={preferences.theme} onChange={onTheme} />
        </Section>

        <Section title="Text">
          <Choice
            label="Font"
            value={fontId(style.font)}
            options={FONTS}
            onChange={(font) => onStyle({ font })}
            styleOf={(id) => ({ fontFamily: fontFamily(id) })}
          />
          <div className="mt-2 flex items-center justify-between">
            <button type="button" onClick={surprise} className="rounded-md px-1.5 py-1 text-muted italic hover:bg-hover hover:text-ink">
              Surprise me{isOwnFont && `: ${style.font}`}
            </button>
            <div className="flex items-center gap-1">
              <IconButton label="Smaller text" icon={Minus} size={15} disabled={style.fontSize <= MIN_FONT_SIZE} onClick={() => onStyle({ fontSize: style.fontSize - 1 })} />
              <span className="w-12 text-center tabular-nums">{style.fontSize} px</span>
              <IconButton label="Larger text" icon={Plus} size={15} disabled={style.fontSize >= MAX_FONT_SIZE} onClick={() => onStyle({ fontSize: style.fontSize + 1 })} />
            </div>
          </div>
        </Section>

        <Section title="Line width">
          <Choice label="Line width" value={preferences.width} options={WIDTHS} onChange={(width) => onChange({ width })} />
        </Section>

        <Section title="Writing">
          <Toggle
            label="Save automatically"
            hint={preferences.autoSave ? undefined : "Notes are still saved when you leave them"}
            checked={preferences.autoSave}
            onChange={() => onChange({ autoSave: !preferences.autoSave })}
          />
          <Toggle label="Hide the bars while typing" checked={preferences.quiet} onChange={() => onChange({ quiet: !preferences.quiet })} />
          <Toggle label="Typewriter mode" hint="Keeps the current line in place" checked={preferences.typewriter} onChange={() => onChange({ typewriter: !preferences.typewriter })} />
          <Toggle
            label="Remember how notes are written"
            hint="To play them back as a film. Includes what you delete, and stays on this computer"
            checked={preferences.replays}
            onChange={() => onChange({ replays: !preferences.replays })}
          />
        </Section>

        <Section title={`Focus mode (${showKeys("mod+shift+f")})`}>
          <Choice label="Keep lit in focus mode" value={preferences.focusOn} options={FOCUS_ON} onChange={(focusOn) => onChange({ focusOn })} />
          <p className="mt-1.5 text-xs text-muted">What stays bright around the cursor</p>
          <Toggle label="Fill the screen" checked={preferences.focusFills} onChange={() => onChange({ focusFills: !preferences.focusFills })} />
        </Section>

        <Section title="Cat">
          <CatPicker value={preferences.cat ? preferences.coat : null} onChange={onCat} />
          <p className="mt-2 mb-1 text-xs text-muted">Follows your pointer, sits in the corner while you write, and can be picked up</p>
          {preferences.cat && (
            <>
              <Toggle
                label="Meows"
                hint="When you pick it up, save, change the text size or reach a goal"
                checked={preferences.meows}
                onChange={() => onChange({ meows: !preferences.meows })}
              />
              <Toggle
                label="Knocks letters off"
                hint="When you stop writing for a while. Your text stays as it is"
                checked={preferences.pranks}
                onChange={() => onChange({ pranks: !preferences.pranks })}
              />
            </>
          )}
        </Section>

      </div>
    </Panel>
  );
}

/** Each theme as a scrap of its own paper. */
function ThemePicker({ value, onChange }: { value: ThemeId; onChange: (theme: ThemeId, button: HTMLElement) => void }) {
  return (
    <div role="group" aria-label="Theme" className="grid grid-cols-4 gap-2">
      {THEMES.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === value}
          onClick={(e) => onChange(id, e.currentTarget)}
          className={cn("group text-xs transition-colors", id === value ? "font-medium" : "text-muted hover:text-ink")}
        >
          <span
            aria-hidden
            className={cn(
              "mb-1 flex h-12 overflow-hidden rounded-lg ring-1 ring-line transition-shadow",
              id === value ? "ring-2 ring-accent" : "group-hover:ring-muted",
            )}
          >
            {(id === "auto" ? ["light", "dark"] : [id]).map((paper) => (
              <span
                key={paper}
                data-theme={paper}
                className="grid flex-1 place-items-center bg-bg text-base font-normal text-ink"
                style={{ fontFamily: fontFamily("serif") }}
              >
                Aa
              </span>
            ))}
          </span>
          {label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-medium text-muted">{title}</h3>
      {children}
    </section>
  );
}
