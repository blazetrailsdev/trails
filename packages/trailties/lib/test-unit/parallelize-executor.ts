import { ActiveSupport } from "@blazetrails/activesupport";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import type { TestProject, Vitest } from "vitest/node";
import { TestParser } from "./test-parser.js";

/** @noRailsEquivalent PERMANENT */
export class ParallelizeExecutor {
  size: number;
  parallelizeWith: string;
  threshold: number;
  private _parallelized: boolean;
  private _testsCount?: number;
  private _files: string[];

  constructor({
    size,
    with: parallelizeWith,
    threshold = ActiveSupport.testParallelizationThreshold,
    files,
  }: {
    size: number;
    with: string;
    threshold?: number;
    files: string[];
  }) {
    this.size = size;
    this.parallelizeWith = parallelizeWith;
    this.threshold = threshold;
    this._parallelized = false;
    this._files = files;
  }

  async start(vitest: Vitest): Promise<void> {
    await TestParser.requireParser();
    if (this.shouldParallelize()) this.parallelize();
    this.showExecutionInfo();

    if (this.isParallelized()) {
      vitest.config.maxWorkers = this.size;
      setEnv("TRAILS_TEST_PARALLELIZE_WITH", this.parallelizeWith);
    } else {
      vitest.config.fileParallelism = false;
    }
  }

  private parallelize(): void {
    this._parallelized = true;
  }

  private isParallelized(): boolean {
    return this._parallelized;
  }

  private shouldParallelize(): boolean {
    return (
      (env.PARALLEL_WORKERS != null || this.testsCount() > this.threshold) && this.isManyWorkers()
    );
  }

  private isManyWorkers(): boolean {
    return this.size > 1;
  }

  private testsCount(): number {
    return (this._testsCount ??= this._files.reduce(
      (sum, file) => sum + TestParser.calls(file).length,
      0,
    ));
  }

  private showExecutionInfo(): void {
    STDOUT.puts(this.executionInfo());
  }

  private executionInfo(): string | undefined {
    if (this.isParallelized()) {
      return `Running ${this.testsCount()} tests in parallel using ${this.size} ${this.parallelizeWith}`;
    } else if (this.isManyWorkers()) {
      return `Running ${this.testsCount()} tests in a single process (parallelization threshold is ${this.threshold})`;
    }
    return undefined;
  }
}

/** @noRailsEquivalent PERMANENT */
export async function setup({ vitest }: TestProject): Promise<void> {
  if (!vitest.config.fileParallelism) return;

  const workers =
    env.PARALLEL_WORKERS != null
      ? Number.parseInt(env.PARALLEL_WORKERS) || 0
      : (vitest.config.maxWorkers ?? navigator.hardwareConcurrency);
  await new ParallelizeExecutor({
    size: Number(workers),
    with: vitest.config.pool === "threads" ? "threads" : "processes",
    files: vitest.state.getPaths(),
  }).start(vitest);
}
