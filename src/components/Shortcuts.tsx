import type { Command } from "../lib/commands";
import { showKeys } from "../lib/keys";
import { Dialog, DialogHeader } from "./ui";

const MARKDOWN = [
  ["# ", "Heading"],
  ["## ", "Subheading"],
  ["> ", "Quote"],
  ["- ", "Bulleted list"],
  ["1. ", "Numbered list"],
  ["[ ] ", "Checklist"],
  ["--- ", "Divider"],
  ["**bold**", "Bold"],
  ["*italic*", "Italic"],
  ["~~gone~~", "Strikethrough"],
  ["`code`", "Code"],
  ["[text](link)", "Link"],
];

export default function Shortcuts({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const formatting = [
    ["mod+b", "Bold"],
    ["mod+i", "Italic"],
    ["mod+u", "Underline"],
  ];
  return (
    <Dialog label="Keyboard shortcuts" onClose={onClose} className="w-[44rem] overflow-y-auto">
      <DialogHeader title="Keyboard shortcuts" onClose={onClose} />
      <div className="grid gap-x-10 gap-y-6 p-6 text-sm sm:grid-cols-2">
        <Keys title="Anywhere" rows={[
            [showKeys("mod+k"), "Search and commands"],
            ...commands.flatMap((c) => (c.keys ? [[showKeys(c.keys), c.title]] : [])),
          ]} />
        <div className="space-y-6">
          <Keys title="Type this at the start of a line, or around words" rows={MARKDOWN} />
          <Keys title="With text selected" rows={formatting.map(([keys, title]) => [showKeys(keys), title])} />
        </div>
      </div>
    </Dialog>
  );
}

function Keys({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium text-muted">{title}</h3>
      <dl className="space-y-1.5">
        {rows.map(([keys, action]) => (
          <div key={keys + action} className="flex items-baseline justify-between gap-4">
            <dt>{action}</dt>
            <dd>
              <kbd className="rounded-md bg-hover px-1.5 py-0.5 font-mono text-xs whitespace-pre">{keys.trimEnd()}</kbd>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
