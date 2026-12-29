import { classModule } from "@blazetrails/ruby-compat/include";
import { Executor } from "@blazetrails/activesupport";
import { Store as QueryCacheStore } from "./connection-adapters/abstract/query-cache.js";
import { ActiveRecord } from "./namespaces.js";
import type { AbstractModel } from "./base.js";

export { QueryCacheStore };

export interface QueryCacheRunTarget {
  readonly queryCacheEnabled: boolean;
  readonly dbConfig?: { readonly queryCache?: unknown } | null;
  enableQueryCacheBang(): void;
}

export interface QueryCacheCompleteTarget {
  disableQueryCacheBang(): void;
  clearQueryCache(): void;
}

export class ExecutorHooks {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static run(): QueryCacheRunTarget[] {
    const allPools: QueryCacheRunTarget[] = [];
    ActiveRecord.Base.connectionHandler.eachConnectionPool((pool) => allPools.push(pool));
    const pools = allPools.filter((pool) => !pool.queryCacheEnabled);
    for (const pool of pools) {
      if (pool.dbConfig?.queryCache === false) continue;
      pool.enableQueryCacheBang();
    }
    return pools;
  }

  static complete(pools: QueryCacheCompleteTarget[]): void {
    for (const pool of pools) {
      pool.disableQueryCacheBang();
      pool.clearQueryCache();
    }
  }
}

export class QueryCache {
  static readonly ExecutorHooks = ExecutorHooks;

  static installExecutorHooks(executor: typeof Executor = Executor): void {
    executor.registerHook(ExecutorHooks);
  }
}

export const ClassMethods = {
  cache<T>(this: AbstractModel, block: () => T | Promise<T>): T | Promise<T> {
    if (this.isConnected() || !this.configurations().empty) {
      const pool = this.connectionPool();
      const wasEnabled = pool.queryCacheEnabled;
      const ensure = () => {
        if (!wasEnabled) pool.clearQueryCache();
      };
      let result: T | Promise<T>;
      try {
        result = pool.enableQueryCache(block);
      } catch (error) {
        ensure();
        throw error;
      }
      if (result instanceof Promise) return result.finally(ensure);
      ensure();
      return result;
    }
    return block();
  },

  uncached<T>(
    this: AbstractModel,
    block: () => T | Promise<T>,
    options: { dirties?: boolean } = {},
  ): T | Promise<T> {
    if (this.isConnected() || !this.configurations().empty) {
      return this.connectionPool().disableQueryCache(block, options);
    }
    return block();
  },
};
