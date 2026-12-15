import { IsolatedExecutionState, Notifications } from "@blazetrails/activesupport";
import { ActiveRecord } from "./namespaces.js";
import * as RuntimeRegistry from "./runtime-registry.js";

export class Stats {
  sqlRuntime: number;
  asyncSqlRuntime: number;
  queriesCount: number;
  cachedQueriesCount: number;

  constructor() {
    this.sqlRuntime = 0.0;
    this.asyncSqlRuntime = 0.0;
    this.queriesCount = 0;
    this.cachedQueriesCount = 0;
  }

  resetRuntimes(): number {
    const sqlRuntimeWas = this.sqlRuntime;
    this.sqlRuntime = 0.0;
    this.asyncSqlRuntime = 0.0;
    return sqlRuntimeWas;
  }

  reset(): void {
    this.sqlRuntime = 0.0;
    this.asyncSqlRuntime = 0.0;
    this.queriesCount = 0;
    this.cachedQueriesCount = 0;
  }
}

export function call(
  name: string,
  start: number,
  finish: number,
  id: string,
  payload: Record<string, unknown>,
): void {
  record(payload.name as string, (finish - start) * 1_000.0, {
    cached: payload.cached as boolean,
    async: payload.async as boolean,
    lockWait: payload.lockWait as number | null,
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
