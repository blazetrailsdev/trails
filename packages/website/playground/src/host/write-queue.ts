export type Changes = Record<string, string | null>;

/** The edits the app image does not hold yet, in the order they were made. */
export class WriteQueue {
  #pending: Changes = {};
  #sent: Changes[] = [];
  #answered: Promise<void> = Promise.resolve();
  readonly #send: (batch: Changes) => Promise<void>;

  /** `send` rejects when the runtime did not take the batch, which is then kept for the next flush. */
  constructor(send: (batch: Changes) => Promise<void>) {
    this.#send = send;
  }

  get hasPending(): boolean {
    return Object.keys(this.#pending).length > 0;
  }

  add(changes: Changes): void {
    this.#pending = { ...this.#pending, ...changes };
  }

  flush(): void {
    if (!this.hasPending) return;
    const batch = this.#pending;
    this.#pending = {};
    this.#sent.push(batch);
    this.#answered = this.#send(batch).then(
      () => void this.#take(batch),
      () => {
        const newer = this.#take(batch);
        const kept = Object.entries(batch).filter(
          ([path]) => !newer.some((changes) => Object.hasOwn(changes, path)),
        );
        this.#pending = { ...Object.fromEntries(kept), ...this.#pending };
      },
    );
  }

  /** Resolves once no batch is unanswered, including those sent while it waits. */
  async settled(): Promise<void> {
    while (this.#sent.length) await this.#answered;
  }

  applyTo(files: Record<string, string>): void {
    for (const [path, text] of Object.entries(Object.assign({}, ...this.#sent, this.#pending))) {
      if (text === null) delete files[path];
      else files[path] = text as string;
    }
  }

  #take(batch: Changes): Changes[] {
    const at = this.#sent.indexOf(batch);
    this.#sent.splice(at, 1);
    return this.#sent.slice(at);
  }
}
