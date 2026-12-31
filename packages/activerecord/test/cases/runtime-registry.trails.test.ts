import { describe, it, expect, beforeEach } from "vitest";
import { stats, reset } from "../../lib/runtime-registry.js";
import {
  IsolatedExecutionState,
  Notifications,
  NotificationEvent,
} from "@blazetrails/activesupport";

interface Payload {
  cached?: boolean;
  async?: boolean;
  lock_wait?: number;
}

let clock = 0;

function instrumentSqlAt(name: string, start: number, finish: number, payload: Payload = {}): void {
  Notifications.publishEvent(
    new NotificationEvent("sql.active_record", start / 1_000.0, finish / 1_000.0, "", {
      name,
      ...payload,
    }),
  );
}

function instrumentSql(name: string, runtime: number, payload: Payload = {}): void {
  instrumentSqlAt(name, clock, (clock += runtime), payload);
}

describe("RuntimeRegistryTest", () => {
  beforeEach(() => {
    reset();
    clock = 0;
  });

  it("sql runtime defaults to zero", () => {
    expect(stats().sqlRuntime).toBe(0);
  });

  it("record increments sql runtime", () => {
    instrumentSql("User Load", 5.0);
    expect(stats().sqlRuntime).toBe(5.0);
  });

  it("record increments queries count", () => {
    instrumentSql("User Load", 1.0);
    instrumentSql("Post Load", 2.0);
    expect(stats().queriesCount).toBe(2);
  });

  it("record does not count TRANSACTION queries", () => {
    instrumentSql("TRANSACTION", 1.0);
    expect(stats().queriesCount).toBe(0);
    expect(stats().sqlRuntime).toBe(1.0);
  });

  it("record does not count SCHEMA queries", () => {
    instrumentSql("SCHEMA", 1.0);
    expect(stats().queriesCount).toBe(0);
  });

  it("record increments cached queries count when cached", () => {
    instrumentSql("User Load", 0.1, { cached: true });
    expect(stats().cachedQueriesCount).toBe(1);
    expect(stats().queriesCount).toBe(1);
  });

  it("record tracks async sql runtime separately", () => {
    instrumentSql("User Load", 10.0, { async: true, lock_wait: 3.0 });
    expect(stats().asyncSqlRuntime).toBe(7.0);
    expect(stats().sqlRuntime).toBe(10.0);
  });

  it("resetRuntimes returns previous sql runtime and resets", () => {
    instrumentSql("User Load", 5.0);
    instrumentSql("Post Load", 3.0, { async: true });
    const was = stats().resetRuntimes();
    expect(was).toBe(8.0);
    expect(stats().sqlRuntime).toBe(0);
    expect(stats().asyncSqlRuntime).toBe(0);
    expect(stats().queriesCount).toBe(2);
  });

  it("reset clears all stats", () => {
    instrumentSql("User Load", 5.0);
    instrumentSql("Post Load", 1.0, { cached: true });
    reset();
    expect(stats().sqlRuntime).toBe(0);
    expect(stats().queriesCount).toBe(0);
    expect(stats().cachedQueriesCount).toBe(0);
  });

  it("notification subscription records sql.active_record events", () => {
    Notifications.instrument("sql.active_record", { name: "User Load" }, () => {});
    expect(stats().queriesCount).toBe(1);
    expect(stats().sqlRuntime).toBeGreaterThanOrEqual(0);
  });

  it("sequential queries give the sum of their durations", () => {
    instrumentSqlAt("User Load", 0, 5);
    instrumentSqlAt("Post Load", 5, 8);
    instrumentSqlAt("Tag Load", 20, 24);
    expect(stats().sqlRuntime).toBe(12.0);
    expect(stats().asyncSqlRuntime).toBe(0);
  });

  it("overlapping queries are counted once", () => {
    instrumentSqlAt("User Load", 0, 10);
    instrumentSqlAt("Post Load", 20, 30);
    instrumentSqlAt("Tag Load", 5, 35);
    instrumentSqlAt("Late Load", 12, 18);
    expect(stats().sqlRuntime).toBe(35.0);
    expect(stats().asyncSqlRuntime).toBe(0);
    expect(stats().queriesCount).toBe(4);
  });

  it("a query published after a later one is counted in its own place", () => {
    instrumentSqlAt("User Load", 20, 30);
    instrumentSqlAt("Post Load", 0, 10);
    instrumentSqlAt("Tag Load", 5, 25);
    expect(stats().sqlRuntime).toBe(30.0);
  });

  it("overlapping async queries leave the time waited for them outside async sql runtime", () => {
    instrumentSqlAt("User Load", 0, 10, { async: true, lock_wait: 4.0 });
    instrumentSqlAt("Post Load", 0, 10, { async: true, lock_wait: 4.0 });
    instrumentSqlAt("Tag Load", 5, 15);
    expect(stats().sqlRuntime).toBe(15.0);
    expect(stats().sqlRuntime - stats().asyncSqlRuntime).toBe(10.0);
  });

  it("keeps counting past the intervals it remembers", () => {
    for (let i = 0; i < 2_500; i++) instrumentSqlAt("User Load", i * 2, i * 2 + 1);
    expect(stats().sqlRuntime).toBeCloseTo(2_500, 3);
  });

  it("queries run in Promise.all give no more than the elapsed time", async () => {
    const startedAt = performance.now();
    await Promise.all(
      [1, 2, 3, 4].map(() =>
        IsolatedExecutionState.fork("overlapping_query", () =>
          Notifications.instrument(
            "sql.active_record",
            { name: "User Load" },
            () => new Promise((resolve) => setTimeout(resolve, 20)),
          ),
        ),
      ),
    );
    expect(stats().queriesCount).toBe(4);
    expect(stats().sqlRuntime).toBeGreaterThan(10);
    expect(stats().sqlRuntime).toBeLessThanOrEqual(performance.now() - startedAt);
  });
});
