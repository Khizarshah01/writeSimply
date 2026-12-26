export interface Change {
  type: "same" | "added" | "removed";
  text: string;
}

/** Above this many differences, comparing word by word stops being useful. */
const MAX_DISTANCE = 1500;

/**
 * What changed between two texts, word by word. Paragraphs are matched first,
 * so a long note with a small edit is compared quickly.
 */
export function diffWords(before: string, after: string): Change[] {
  const changes: Change[] = [];
  let removed = "";
  let added = "";
  const settle = () => {
    if (removed && added) compare(split(removed), split(added)).forEach((c) => push(changes, c));
    else if (removed) push(changes, { type: "removed", text: removed });
    else if (added) push(changes, { type: "added", text: added });
    removed = added = "";
  };
  for (const change of compare(lines(before), lines(after))) {
    if (change.type === "removed") removed += change.text;
    else if (change.type === "added") added += change.text;
    else {
      settle();
      push(changes, change);
    }
  }
  settle();
  return changes;
}

const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+/g) ?? [];
const split = (text: string) => text.match(/\s+|[\p{L}\p{N}'’]+|[^\s\p{L}\p{N}]/gu) ?? [];

function push(changes: Change[], change: Change) {
  if (!change.text) return;
  const last = changes[changes.length - 1];
  if (last?.type === change.type) last.text += change.text;
  else changes.push({ ...change });
}

/** Myers' algorithm, after setting aside what is shared at both ends. */
function compare(a: string[], b: string[]): Change[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;

  const changes: Change[] = [];
  push(changes, { type: "same", text: a.slice(0, start).join("") });
  for (const change of shortestEdit(a.slice(start, a.length - end), b.slice(start, b.length - end))) {
    push(changes, change);
  }
  push(changes, { type: "same", text: a.slice(a.length - end).join("") });
  return changes;
}

function shortestEdit(a: string[], b: string[]): Change[] {
  const replaced: Change[] = [
    { type: "removed", text: a.join("") },
    { type: "added", text: b.join("") },
  ];
  if (!a.length || !b.length) return replaced;

  const furthest = new Map<number, number>([[1, 0]]);
  const trail: Map<number, number>[] = [];
  const limit = Math.min(a.length + b.length, MAX_DISTANCE);
  for (let distance = 0; distance <= limit; distance++) {
    trail.push(new Map(furthest));
    for (let k = -distance; k <= distance; k += 2) {
      const down = k === -distance || (k !== distance && furthest.get(k - 1)! < furthest.get(k + 1)!);
      let x = down ? furthest.get(k + 1)! : furthest.get(k - 1)! + 1;
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
      furthest.set(k, x);
      if (x >= a.length && x - k >= b.length) return walkBack(a, b, trail);
    }
  }
  return replaced;
}

function walkBack(a: string[], b: string[], trail: Map<number, number>[]): Change[] {
  const changes: Change[] = [];
  let x = a.length;
  let y = b.length;
  for (let distance = trail.length - 1; distance >= 0; distance--) {
    const furthest = trail[distance];
    const k = x - y;
    const down = k === -distance || (k !== distance && furthest.get(k - 1)! < furthest.get(k + 1)!);
    const previousX = furthest.get(down ? k + 1 : k - 1)!;
    const previousY = previousX - (down ? k + 1 : k - 1);
    while (x > previousX && y > previousY && x > 0 && y > 0) {
      changes.push({ type: "same", text: a[--x] });
      y--;
    }
    if (distance === 0) break;
    if (down) changes.push({ type: "added", text: b[--y] });
    else changes.push({ type: "removed", text: a[--x] });
  }
  return changes.reverse();
}
