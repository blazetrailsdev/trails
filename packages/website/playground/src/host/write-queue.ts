export type Changes = Record<string, string | null>;

/** The edits the app image does not hold yet, in the order they were made. */
export class WriteQueue {
  #pending: Changes = {};
  #sent: { changes: Changes; answered: Promise<void> }[] = [];
  readonly #send: (batch: Changes) => Promise<void>;

  /** `send` rejects when the runtime did not take the batch, which is then kept for the next flush. */
  constructor(send: (batch: Changes) => Promise<void>) {
    this.#send = send;
  }

  get pendingPaths(): string[] {
    return Object.keys(this.#pending);
  }

  add(changes: Changes): void {
    this.#pending = { ...this.#pending, ...changes };
  }

  flush(): void {
    if (!this.pendingPaths.length) return;
    const batch = this.#pending;
    this.#pending = {};
    const changes = { ...batch };
    const answered = this.#send(batch).then(
      () => {
        for (const older of this.#sent.slice(0, this.#take(changes)))
          for (const path of Object.keys(changes)) delete older.changes[path];
      },
      () => {
        const newer = this.#sent.slice(this.#take(changes));
        const kept = Object.entries(changes).filter(
          ([path]) => !newer.some((sent) => Object.hasOwn(sent.changes, path)),
        );
        this.#pending = { ...Object.fromEntries(kept), ...this.#pending };
      },
    );
    this.#sent.push({ changes, answered });
  }

  /** Resolves once no batch is unanswered, including those sent while it waits. */
  async settled(): Promise<void> {
    while (this.#sent.length) await Promise.all(this.#sent.map(({ answered }) => answered));
  }

  applyTo(files: Record<string, string>): void {
    for (const [path, text] of Object.entries(
      Object.assign({}, ...this.#sent.map(({ changes }) => changes), this.#pending),
    )) {
      if (text === null) delete files[path];
      else files[path] = text as string;
    }
  }

  #take(changes: Changes): number {
    const at = this.#sent.findIndex((sent) => sent.changes === changes);
    this.#sent.splice(at, 1);
    return at;
  }
}
