import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { testParallelizationThreshold } from "../active-support.js";
import { sum } from "../enumerable-utils.js";
import { TestCase } from "../test-case.js";

/** @noRailsEquivalent PERMANENT */
export interface ParallelExecutor {
  size: number;
  start(): unknown;
  shutdown(): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface Runnable {
  runnableMethods(): unknown[];
}

export class ParallelizeExecutor {
  readonly size: number;
  readonly parallelizeWith: string;
  readonly threshold: number;
  /** @internal */
  private _parallelized: boolean;
  /** @internal */
  private _parallelExecutor?: ParallelExecutor;
  /** @internal */
  private _testsCount?: number;
  /** @internal */
  private _executor: (size: number) => ParallelExecutor;
  /** @internal */
  private _runnables: () => Runnable[];

  constructor({
    size,
    with: with_,
    threshold = testParallelizationThreshold(),
    executor,
    runnables,
  }: {
    size: number;
    with: string;
    threshold?: number;
    executor: (size: number) => ParallelExecutor;
    runnables: () => Runnable[];
  }) {
    this.size = size;
    this.parallelizeWith = with_;
    this.threshold = threshold;
    this._parallelized = false;
    this._executor = executor;
    this._runnables = runnables;
  }

  async start(): Promise<void> {
    if (this.isShouldParallelize()) this.parallelize();
    this.showExecutionInfo();

    if (this.isParallelized()) await this.parallelExecutor().start();
  }

  async shutdown(): Promise<void> {
    if (this.isParallelized()) await this.parallelExecutor().shutdown();
  }

  /** @internal */
  private parallelExecutor(): ParallelExecutor {
    return (this._parallelExecutor ??= this.buildParallelExecutor());
  }

  /** @internal */
  private buildParallelExecutor(): ParallelExecutor {
    switch (this.parallelizeWith) {
      case "processes":
        return this._executor(this.size);
      case "threads":
        if ("lockThreads" in TestCase) TestCase.lockThreads = false;
        return this._executor(this.size);
      default:
        throw new ArgumentError(
          `${this.parallelizeWith} is not a supported parallelization executor.`,
        );
    }
  }

  /** @internal */
  private parallelize(): void {
    this._parallelized = true;
  }

  /** @internal */
  private isParallelized(): boolean {
    return this._parallelized;
  }

  /** @internal */
  private isShouldParallelize(): boolean {
    return (
      (env["PARALLEL_WORKERS"] != null || this.testsCount() > this.threshold) &&
      this.isManyWorkers()
    );
  }

  /** @internal */
  private isManyWorkers(): boolean {
    return this.size > 1;
  }

  /** @internal */
  private testsCount(): number {
    return (this._testsCount ??= sum(
      this._runnables(),
      (runnable) => runnable.runnableMethods().length,
    ));
  }

  /** @internal */
  private showExecutionInfo(): void {
    STDOUT.puts(this.executionInfo());
  }

  /** @internal */
  private executionInfo(): string | undefined {
    if (this.isParallelized()) {
      return `Running ${this.testsCount()} tests in parallel using ${this.parallelExecutor().size} ${this.parallelizeWith}`;
    } else if (this.isManyWorkers()) {
      return `Running ${this.testsCount()} tests in a single process (parallelization threshold is ${this.threshold})`;
    }
    return undefined;
  }
}
