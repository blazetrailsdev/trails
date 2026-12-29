import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModAppendFeatures } from "@blazetrails/ruby-compat/include";
import { describe, it, expect, vi } from "vitest";
import { fixtures } from "../support/use-fixtures.js";
import { Base } from "../../lib/base.js";
import { Task } from "../models/task.js";
import { Result } from "../../lib/result.js";
import { Notifications, type NotificationEvent } from "@blazetrails/activesupport";
import * as Types from "@blazetrails/activemodel";
import { Attribute } from "@blazetrails/activemodel";
import {
  QueryCache,
  Store,
  type QueryCacheHost,
} from "../../lib/connection-adapters/abstract/query-cache.js";
import { DatabaseStatements } from "../../lib/connection-adapters/abstract/database-statements.js";
import { AbstractAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import { FutureResult, type FutureResultPool } from "../../lib/future-result.js";
import { QueryAttribute } from "../../lib/relation/query-attribute.js";
import { Array as OidArray } from "../../lib/connection-adapters/postgresql/oid/array.js";
import { DateTime } from "../../lib/type/date-time.js";
import { Time as TimeType } from "../../lib/type/time.js";
import { Time } from "@blazetrails/date";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";

constSet(TopLevel, "Task", Task);

type SqlPayload = {
  cached?: boolean;
  name?: unknown;
  binds?: unknown[];
  type_casted_binds?: unknown;
};

async function capture(fn: () => Promise<void>): Promise<SqlPayload[]> {
  const payloads: SqlPayload[] = [];
  const sub = Notifications.subscribe("sql.active_record", (e) => {
    payloads.push((e as NotificationEvent & { payload: SqlPayload }).payload);
  });
  try {
    await fn();
  } finally {
    Notifications.unsubscribe(sub);
  }
  return payloads;
}

function overSuper(
  props: object,
  superSelectAll: (...args: never[]) => unknown,
): { selectAll(...args: unknown[]): unknown } {
  class Parent {
    selectAll(...args: unknown[]): unknown {
      return (superSelectAll as (...a: unknown[]) => unknown)(...args);
    }
  }
  class Host extends Parent {}
  rbModAppendFeatures(Host, QueryCache);
  return Object.assign(new Host(), props);
}

describe("cacheNotificationInfo payload (trails)", () => {
  fixtures(["tasks"]);

  it("stores type_casted_binds lazily", async () => {
    const payloads = await capture(async () => {
      await Task.cache(async () => {
        await Task.find(1);
        await Task.find(1);
      });
    });

    const cached = payloads.filter((p) => p.cached);
    expect(cached.length).toBe(1);
    const lazy = cached[0].type_casted_binds;
    expect(typeof lazy).toBe("function");
    expect((lazy as () => unknown[])()).toHaveLength((cached[0].binds ?? []).length);
  });

  it("defers the cast until the slot is read", async () => {
    let casts = 0;
    const countingType = new Types.IntegerType();
    countingType.serialize = (value: unknown) => {
      casts++;
      return value;
    };
    const probe = Attribute.withCastValue("id", 1, countingType);

    const connection = (await Base.leaseConnection()) as unknown as {
      cacheNotificationInfo(
        sql: string,
        name: string | null | undefined,
        binds: unknown[],
      ): SqlPayload;
      typeCastedBinds(binds: unknown[]): unknown[];
    };

    const payload = connection.cacheNotificationInfo("select 1", "Probe", [probe]);
    expect(casts).toBe(0);

    const casted = (payload.type_casted_binds as () => unknown[])();
    expect(casts).toBe(1);
    expect(casted).toHaveLength(1);
    expect(Number(casted[0])).toBe(1);
    expect(casted).toEqual(connection.typeCastedBinds([1]));
  });

  it("passes name through unchanged", async () => {
    const payloads = await capture(async () => {
      await Task.cache(async () => {
        await Task.find(1);
        await Task.find(1);
      });
    });

    const cached = payloads.filter((p) => p.cached);
    expect(cached.length).toBe(1);
    expect(cached[0].name).toBe("Task Load");
  });

  it("does not coerce a nameless query to SQL", async () => {
    const connection = (await Base.leaseConnection()) as unknown as {
      cache<T>(fn: () => T | Promise<T>): Promise<T>;
      selectAll(sql: string): Promise<unknown>;
    };

    const payloads = await capture(async () => {
      await connection.cache(async () => {
        await connection.selectAll("select 1");
        await connection.selectAll("select 1");
      });
    });

    const cached = payloads.filter((p) => p.cached);
    const uncached = payloads.filter((p) => !p.cached);
    expect(cached.length).toBe(1);
    expect(uncached.length).toBe(1);
    expect(cached[0].name).toBeNull();
    expect(uncached[0].name).toBe(cached[0].name);
  });
});

describe("Store max size eviction gate (trails)", () => {
  const fill = async (store: Store, keys: string[]): Promise<void> => {
    for (const key of keys) {
      await store.computeIfAbsent(key, () => Promise.resolve(new Result(["key"], [[key]])));
    }
  };

  it("a null max size is unbounded and never evicts", async () => {
    const store = new Store(null, null);
    store.enabled = true;
    await fill(
      store,
      Array.from({ length: 200 }, (_, i) => `k${i}`),
    );
    expect(store.size).toBe(200);
  });

  it("an integer max size caps the map and evicts the oldest entry", async () => {
    const store = new Store(null, 2);
    store.enabled = true;
    await fill(store, ["a", "b", "c"]);
    expect(store.size).toBe(2);
    expect(store.get("a")).toBeUndefined();
    expect(store.get("b")?.toArray()).toEqual([{ key: "b" }]);
    expect(store.get("c")?.toArray()).toEqual([{ key: "c" }]);
  });

  it("a hit refreshes the entry so the shift evicts a colder key", async () => {
    const store = new Store(null, 2);
    store.enabled = true;
    await fill(store, ["a", "b"]);
    await store.computeIfAbsent("a", () => Promise.reject(new Error("miss")));
    await fill(store, ["c"]);
    expect(store.get("a")?.toArray()).toEqual([{ key: "a" }]);
    expect(store.get("b")).toBeUndefined();
  });

  it("a concurrent miss on the same key does not overwrite the stored value", async () => {
    const store = new Store(null, null);
    store.enabled = true;
    let resolveSecond: (result: Result) => void = () => {};
    const second = new Promise<Result>((resolve) => {
      resolveSecond = resolve;
    });
    const first = store.computeIfAbsent("a", () =>
      Promise.resolve(new Result(["key"], [["first"]])),
    );
    const later = store.computeIfAbsent("a", () => second);
    await first;
    resolveSecond(new Result(["key"], [["second"]]));
    expect((await later).toArray()).toEqual([{ key: "first" }]);
    expect(store.get("a")?.toArray()).toEqual([{ key: "first" }]);
  });
});

describe("schema reflection does not dirty the query cache (trails)", () => {
  fixtures(["tasks"]);

  it("internalExecQuery leaves cached results in place", async () => {
    await Task.cache(async () => {
      await Task.find(1);
      const conn = await Base.leaseConnection();
      const cachedBefore = conn.queryCache?.size ?? 0;
      expect(cachedBefore).toBeGreaterThan(0);

      await conn.columns("tasks");

      expect(conn.queryCache?.size).toBe(cachedBefore);
      await assertNoQueries(async () => {
        await Task.find(1);
      });
    });
  });

  it("internalExecQuery bypasses the wrapped execute entirely", async () => {
    const conn = (await Base.leaseConnection()) as unknown as {
      execute: (...a: unknown[]) => unknown;
      internalExecQuery: (sql: string, name?: string | null) => Promise<unknown>;
    };
    const execute = vi.spyOn(conn, "execute");
    try {
      await conn.internalExecQuery("SELECT 1", "SCHEMA");
      expect(execute).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("select_all async arm on a cache miss (trails)", () => {
  it("returns the FutureResult super answers, not a promise of it", () => {
    const future = new FutureResult({} as FutureResultPool, ["SELECT 1", null, []]);
    const host = {
      _queryCache: { enabled: true },
      lookupSqlCache: () => undefined,
    } as unknown as QueryCacheHost;

    const result = overSuper(host, () => future).selectAll("SELECT 1", null, [], { async: true });

    expect(result).toBe(future);
  });
});

describe("the query cache key", () => {
  const cachingHost = () => {
    const queryCache = new Store(null, null);
    queryCache.enabled = true;
    const run = vi.fn((_sql: string, _name: unknown, binds: unknown[]) =>
      Promise.resolve(new Result(["title"], [binds])),
    );
    const props = { _queryCache: queryCache, cacheNotificationInfoResult: () => ({}) };
    return { host: overSuper(props, run), run };
  };

  const expectOneEntryEach = async (binds: (() => unknown)[]): Promise<void> => {
    const { host, run } = cachingHost();
    const stored: unknown[] = [];
    for (const bind of binds) {
      const value = bind();
      stored.push(value);
      const result = (await host.selectAll("SELECT ?", null, [value])) as Result;
      expect(result.rows[0][0]).toBe(value);
    }
    for (const [i, bind] of binds.entries()) {
      const result = (await host.selectAll("SELECT ?", null, [bind()])) as Result;
      expect(result.rows[0][0]).toBe(stored[i]);
    }
    expect(run).toHaveBeenCalledTimes(binds.length);
  };

  it("tells apart each Symbol, String and nil a query binds", async () => {
    const values = [Symbol.for("c"), Symbol.for("d"), null, "c", ":c"];
    await expectOneEntryEach(values.map((value) => () => value));
  });

  it("tells a bigint from the String JSON writes it as", async () => {
    await expectOneEntryEach([() => 5n, () => "5n", () => "5"]);
  });

  it("tells apart NaN, each Infinity and nil", async () => {
    const values = [NaN, Infinity, -Infinity, null, "NaN"];
    await expectOneEntryEach(values.map((value) => () => value));
  });

  it("hits for a repeated BigDecimal", async () => {
    const values = ["1.5", "2.5"];
    await expectOneEntryEach(values.map((value) => () => new BigDecimal(value)));
  });

  it("tells apart two times a query attribute serializes", async () => {
    const type = new DateTime({ precision: 6 });
    const at = (usec: number) => () => new QueryAttribute("written_on", Time.at(1, usec), type);
    await expectOneEntryEach([at(123456), at(123457)]);
  });

  it("tells apart two times of day a query attribute serializes", async () => {
    const type = new TimeType({ precision: 6 });
    const at = (time: string) => () =>
      new QueryAttribute("bonus_time", type.cast(`2000-01-01 ${time}`), type);
    await expectOneEntryEach([at("10:00:00"), at("11:00:00")]);
  });

  it("hits for a repeated PostgreSQL array", async () => {
    const tags =
      (...values: string[]) =>
      () =>
        new QueryAttribute("tags", values, new OidArray(new Types.StringType()));
    await expectOneEntryEach([tags("a", "b"), tags("a", "c"), tags("a,b")]);
  });

  it("answers the right rows for a binary query attribute", async () => {
    const { host, run } = cachingHost();
    const type = new Types.BinaryType();
    for (const byte of [1, 2, 1]) {
      const bind = new QueryAttribute("data", new Uint8Array([byte]), type);
      const result = (await host.selectAll("SELECT ?", null, [bind])) as Result;
      expect((result.rows[0][0] as QueryAttribute).valueBeforeTypeCast).toEqual(
        new Uint8Array([byte]),
      );
    }
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("QueryCache.included wires the including adapter class", () => {
  it("wraps the dirtying methods on the class itself", () => {
    const proto = AbstractAdapter.prototype as unknown as Record<string, unknown>;
    const statements = DatabaseStatements as unknown as Record<string, unknown>;
    for (const name of [
      "execQuery",
      "execute",
      "create",
      "insert",
      "update",
      "delete",
      "truncate",
      "truncateTables",
      "rollbackToSavepoint",
      "rollbackDbTransaction",
      "restartDbTransaction",
      "execInsertAll",
    ]) {
      expect(Object.hasOwn(proto, name), name).toBe(true);
      expect(proto[name], name).toBeTypeOf("function");
      expect(proto[name], name).not.toBe(statements[name]);
    }
  });
});
