export interface Command {
  id: string;
  title: string;
  group: "Note" | "Write" | "View" | "Export";
  keys?: string;
  /** Shown as a tick, for commands that switch something on and off. */
  on?: boolean;
  run: () => void;
}
