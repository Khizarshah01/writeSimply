/**
 * Runs a task once things have been quiet for `wait` milliseconds, but never
 * later than `limit` after it was first asked for.
 */
export class Soon {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private since: number | null = null;

  constructor(
    private task: () => void,
    private wait: number,
    private limit: number,
  ) {}

  get pending() {
    return this.since !== null;
  }

  ask() {
    const now = Date.now();
    this.since ??= now;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.now(), Math.max(0, Math.min(this.wait, this.since + this.limit - now)));
  }

  /** Runs it at once. */
  now() {
    this.cancel();
    this.task();
  }

  cancel() {
    clearTimeout(this.timer);
    this.since = null;
  }
}
