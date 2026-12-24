import type { Merge } from "./doc/diff";

type MergeFn<S> = (base: S, mine: S, theirs: S) => Merge<S>;
const LIMIT = 100;
/** Changes closer together than this are one undo step. */
const BURST_MS = 600;

/** What is on screen, with the steps before and after it. */
export class EditHistory<S> {
  private past: S[] = [];
  private future: S[] = [];
  private lastEdit = -Infinity;
  constructor(public now: S) {}

  get undoable() { return this.past.length; }
  get redoable() { return this.future.length; }

  /** An edit. Typing bursts are grouped; `apart` makes this one its own step. */
  edit(next: S, { at = Date.now(), apart = false } = {}) {
    if (apart || at - this.lastEdit > BURST_MS) {
      this.past.push(this.now);
      if (this.past.length > LIMIT) this.past.shift();
      this.lastEdit = apart ? -Infinity : at;
    }
    this.future = [];
    this.now = next;
  }

  undo = () => this.step(this.past, this.future);
  redo = () => this.step(this.future, this.past);
  private step(from: S[], to: S[]): boolean {
    if (!from.length) return false;
    to.push(this.now);
    this.now = from.pop()!;
    this.lastEdit = -Infinity;
    return true;
  }

  /**
   * Another tab saved first. Its work goes into every step, not only the current one,
   * so undo takes back what was done here and nothing of theirs. Returns what both changed.
   */
  absorb(base: S, theirs: S, merge: MergeFn<S>): string[] {
    const join = (s: S) => merge(base, s, theirs);
    const { spec, conflicts } = join(this.now);
    const rebased = new Map<S, S>();
    const all = (list: S[]) => list.map((s) => { if (!rebased.has(s)) rebased.set(s, join(s).spec); return rebased.get(s)!; });
    this.past = all(this.past);
    this.future = all(this.future);
    this.now = spec;
    this.lastEdit = -Infinity;
    return conflicts;
  }
}

/** Browsers refuse a request that should outlive the page when it is over 64 KB, counted in bytes. */
export const outlivesPage = (body: string) => new TextEncoder().encode(body).length < 60_000;

export type Refusal = "signed-out" | "gone" | "refused";
/** Why a save was turned down, as far as the customer can do something about it. 429 and server errors are retried. */
export const refusal = (status: number): Refusal | null => (status === 401 ? "signed-out" : status === 404 ? "gone" : status >= 400 && status < 500 && status !== 429 ? "refused" : null);
