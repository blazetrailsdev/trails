type Hook = (number: number) => unknown;
type CleanupHook = (number?: number) => unknown;

/** @internal */
export class Parallelization {
  private static _beforeForkHooks: (() => unknown)[] = [];

  static beforeForkHook(blk: () => unknown): void {
    this._beforeForkHooks.push(blk);
  }

  static get beforeForkHooks(): (() => unknown)[] {
    return this._beforeForkHooks;
  }

  private static _afterForkHooks: Hook[] = [];

  static afterForkHook(blk: Hook): void {
    this._afterForkHooks.push(blk);
  }

  static get afterForkHooks(): Hook[] {
    return this._afterForkHooks;
  }

  private static _runCleanupHooks: CleanupHook[] = [];

  static runCleanupHook(blk: CleanupHook): void {
    this._runCleanupHooks.push(blk);
  }

  static get runCleanupHooks(): CleanupHook[] {
    return this._runCleanupHooks;
  }

  private _workerCount: number;

  constructor(workerCount: number) {
    this._workerCount = workerCount;
  }

  async beforeFork(): Promise<void> {
    for (const hook of Parallelization.beforeForkHooks) await hook();
  }

  get size(): number {
    return this._workerCount;
  }

  async shutdown(): Promise<void> {
    for (const hook of Parallelization.runCleanupHooks) await hook();
  }
}
