import { attrInternal, Concern, extend, pluralize, toF } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/class-module";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Railties } from "../namespaces.js";
import * as RuntimeRegistry from "../runtime-registry.js";

interface ControllerRuntimeHost {
  dbRuntime: number | null;
  logger?: { isInfo?(): boolean } | null;
}

interface ControllerClass {
  logProcessAction(payload: Record<string, unknown>): string[];
}

export function logProcessAction(
  this: ControllerClass,
  payload: Record<string, unknown>,
): string[] {
  const messages = rbCallSuper(this, logProcessAction, payload) as string[];
  const dbRuntime = payload["db_runtime"];

  if (dbRuntime != null && dbRuntime !== false) {
    const queriesCount = (payload["queries_count"] as number | undefined) || 0;
    const cachedQueriesCount = (payload["cached_queries_count"] as number | undefined) || 0;
    messages.push(
      `ActiveRecord: ${toF(String(dbRuntime)).toFixed(1)}ms (${queriesCount} ` +
        `${pluralize("query", queriesCount)}, ${cachedQueriesCount} cached)`,
    );
  }

  return messages;
}

export const ClassMethods = { logProcessAction };

/** @internal */
export function processAction(
  this: ControllerRuntimeHost,
  action: string,
  ...args: unknown[]
): unknown {
  RuntimeRegistry.reset();
  return rbCallSuper(this, processAction, action, ...args);
}

/** @internal */
export function cleanupViewRuntime<T>(this: ControllerRuntimeHost, block: () => T): T {
  if (this.logger?.isInfo?.()) {
    const runtimeStats = RuntimeRegistry.stats();
    const dbRtBeforeRender = runtimeStats.resetRuntimes();
    this.dbRuntime = (this.dbRuntime ?? 0) + dbRtBeforeRender;
    const runtime = rbCallSuper(this, cleanupViewRuntime, block);
    const subtractQueries = (elapsed: number): number => {
      const queriesRt = runtimeStats.sqlRuntime - runtimeStats.asyncSqlRuntime;
      const dbRtAfterRender = runtimeStats.resetRuntimes();
      this.dbRuntime = (this.dbRuntime ?? 0) + dbRtAfterRender;
      return Math.max(elapsed - queriesRt, 0.0);
    };
    if (typeof (runtime as PromiseLike<number> | null)?.then === "function") {
      return Promise.resolve(runtime as PromiseLike<number>).then(subtractQueries) as T;
    }
    return subtractQueries(runtime as number) as T;
  } else {
    return rbCallSuper(this, cleanupViewRuntime, block) as T;
  }
}

/** @internal */
export function appendInfoToPayload(
  this: ControllerRuntimeHost,
  payload: Record<string, unknown>,
): void {
  rbCallSuper(this, appendInfoToPayload, payload);

  const runtimeStats = RuntimeRegistry.stats();
  payload["db_runtime"] = (this.dbRuntime ?? 0) + runtimeStats.sqlRuntime;
  payload["queries_count"] = runtimeStats.queriesCount;
  payload["cached_queries_count"] = runtimeStats.cachedQueriesCount;
  runtimeStats.reset();
}

export class ControllerRuntime {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static ClassMethods = ClassMethods;
}
extend(ControllerRuntime, Concern);
/** @internal */
attrInternal.call(ControllerRuntime.prototype, "dbRuntime");
Object.assign(ControllerRuntime.prototype, {
  processAction,
  cleanupViewRuntime,
  appendInfoToPayload,
});
Railties.ControllerRuntime = ControllerRuntime;
