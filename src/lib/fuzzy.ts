/**
 * How well `query` matches `text`, or 0 if it doesn't. Letters must appear in
 * order; runs of letters and starts of words count for more.
 */
export function matchScore(query: string, text: string): number {
  const wanted = query.toLowerCase().replace(/\s+/g, "");
  const target = text.toLowerCase();
  if (!wanted) return 1;
  const whole = target.indexOf(query.trim().toLowerCase());
  if (whole >= 0) return 1000 - Math.min(whole, 400) - Math.min(target.length, 400) / 10;

  let score = 0;
  let run = 0;
  let at = 0;
  let first = -1;
  for (const letter of wanted) {
    const found = target.indexOf(letter, at);
    if (found < 0) return 0;
    const startsWord = found === 0 || /[\s/\-_.(]/.test(target[found - 1]);
    run = found === at && at > 0 ? run + 1 : 0;
    score += 1 + run * 2 + (startsWord ? 6 : 0);
    at = found + 1;
    if (first < 0) first = found;
  }
  // Letters scattered across a text are a coincidence unless they are initials.
  const compact = at - first <= wanted.length * 5;
  const initials = score >= wanted.length * 5;
  return compact || initials ? score : 0;
}

export function rank<T>(query: string, items: T[], label: (item: T) => string): T[] {
  if (!query.trim()) return items;
  return items
    .map((item) => ({ item, score: matchScore(query, label(item)) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}
