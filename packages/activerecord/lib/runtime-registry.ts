import { IsolatedExecutionState, Notifications } from "@blazetrails/activesupport";
import { Process } from "@blazetrails/ruby-compat/process";
import { ActiveRecord } from "./namespaces.js";
import * as RuntimeRegistry from "./runtime-registry.js";

type Interval = [start: number, finish: number];

const MAX_INTERVALS = 1_000;

export class Stats {
  sqlRuntime!: number;
  asyncSqlRuntime!: number;
  queriesCount!: number;
  cachedQueriesCount!: number;
  #queried!: Interval[];
  #waited!: Interval[];
  #runtimesResetAt!: number;

  constructor() {
    this.reset();
  }

  resetRuntimes(): number {
    const sqlRuntimeWas = this.sqlRuntime;
    this.sqlRuntime = 0.0;
    this.asyncSqlRuntime = 0.0;
    this.#runtimesResetAt = Process.clockGettime(Process.CLOCK_MONOTONIC, ":float_millisecond");
    return sqlRuntimeWas;
  }

  reset(): void {
    this.sqlRuntime = 0.0;
    this.asyncSqlRuntime = 0.0;
    this.queriesCount = 0;
    this.cachedQueriesCount = 0;
    this.#queried = [];
    this.#waited = [];
    this.#runtimesResetAt = 0.0;
  }

  /** @noRailsEquivalent PERMANENT */
  withoutOverlap(
    start: number,
    finish: number,
    lockWait: number,
  ): { runtime: number; lockWait: number } {
    const addInterval = (intervals: Interval[], start: number, finish: number): number => {
      if (finish <= start) return 0.0;

      let last = intervals.length;
      while (last > 0 && intervals[last - 1][0] > finish) last -= 1;

      const merged: Interval = [start, finish];
      let added = finish - start;
      let first = last;
      while (first > 0 && intervals[first - 1][1] >= start) {
        first -= 1;
        const [otherStart, otherFinish] = intervals[first];
        added -= Math.min(finish, otherFinish) - Math.max(start, otherStart);
        merged[0] = Math.min(merged[0], otherStart);
        merged[1] = Math.max(merged[1], otherFinish);
      }
      intervals.splice(first, last - first, merged);

      if (intervals.length > MAX_INTERVALS) {
        intervals.splice(0, 2, [intervals[0][0], intervals[1][1]]);
      }
      return Math.max(added, 0.0);
    };

    return {
      runtime: addInterval(this.#queried, start, finish),
      lockWait: addInterval(
        this.#waited,
        Math.max(finish - lockWait, this.#runtimesResetAt),
        finish,
      ),
    };
  }
}

export function call(
  name: string,
  start: number,
  finish: number,
  id: string,
  payload: Record<string, unknown>,
): void {
  const startMs = start * 1_000.0;
  const finishMs = finish * 1_000.0;
  const { runtime, lockWait } = RuntimeRegistry.stats().withoutOverlap(
    startMs,
    finishMs,
    payload.async ? ((payload.lock_wait as number | null | undefined) ?? 0.0) : finishMs - startMs,
  );
  record(payload.name as string, runtime, {
    cached: payload.cached as boolean,
    async: (payload.async as boolean) || lockWait !== runtime,
    lockWait,
  });
}

export function record(
  queryName: string,
  runtime: number,
  {
    cached = false,
    async = false,
    lockWait = null,
  }: { cached?: boolean; async?: boolean; lockWait?: number | null } = {},
): void {
  const stats = RuntimeRegistry.stats();

  if (!(queryName === "TRANSACTION" || queryName === "SCHEMA")) {
    stats.queriesCount += 1;
    if (cached) stats.cachedQueriesCount += 1;
  }

  if (async) {
    stats.asyncSqlRuntime += runtime - lockWait!;
  }
  stats.sqlRuntime += runtime;
}

export function stats(): Stats {
  return (
    IsolatedExecutionState.get<Stats>("active_record_runtime") ??
    IsolatedExecutionState.set("active_record_runtime", new Stats())
  );
}

export function reset(): void {
  stats().reset();
}

Notifications.monotonicSubscribe("sql.active_record", RuntimeRegistry);

ActiveRecord.RuntimeRegistry = RuntimeRegistry;
