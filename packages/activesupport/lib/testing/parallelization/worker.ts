import { TestCase } from "../../test-case.js";
import { Parallelization } from "../parallelization.js";

/** @internal */
export class Worker {
  private _number: number;

  constructor(number: number) {
    this._number = number;
  }

  async afterFork(): Promise<void> {
    TestCase.parallelWorkerId = this._number;

    for (const cb of Parallelization.afterForkHooks) await cb(this._number);
  }

  async runCleanup(): Promise<void> {
    for (const cb of Parallelization.runCleanupHooks) await cb(this._number);
  }
}
