export class BusyError extends Error {
  constructor() { super("The server is busy. Try again in a minute."); }
}

/** A small semaphore: `size` jobs at once, the rest queue, and nobody queues longer than `maxWaitMs`. */
export class Gate {
  private active = 0;
  private waiting: { start: () => void; timer: NodeJS.Timeout }[] = [];
  constructor(private size: number, private maxWaitMs: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active < this.size) this.active++;
    else {
      await new Promise<void>((resolve, reject) => {
        const entry = {
          start: () => { clearTimeout(entry.timer); resolve(); },
          timer: setTimeout(() => { this.waiting = this.waiting.filter((w) => w !== entry); reject(new BusyError()); }, this.maxWaitMs),
        };
        this.waiting.push(entry);
      });
    }
    try {
      return await fn();
    } finally {
      // Hand the slot straight to the next in line, so a newcomer can't slip in between.
      const next = this.waiting.shift();
      if (next) next.start();
      else this.active--;
    }
  }
}
