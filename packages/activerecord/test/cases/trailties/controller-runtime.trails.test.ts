import { setTimeout as sleep } from "timers/promises";
import { describe, it, expect, beforeEach } from "vitest";
import {
  Benchmark,
  Concern,
  extend,
  include,
  NotificationEvent,
  Notifications,
} from "@blazetrails/activesupport";
import { ControllerRuntime, logProcessAction } from "../../../lib/trailties/controller-runtime.js";
import * as RuntimeRegistry from "../../../lib/runtime-registry.js";

const FakeInstrumentation = {
  processAction(this: FakeController, action: string, ...args: unknown[]): unknown {
    this.processedWith = [action, ...args];
    return undefined;
  },
  cleanupViewRuntime<T>(block: () => T): T {
    return block();
  },
  appendInfoToPayload(this: FakeController, payload: Record<string, unknown>): void {
    payload.view_runtime = this.viewRuntime;
  },
} as unknown as Record<string, unknown> & { ClassMethods: object };
extend(FakeInstrumentation, Concern);
FakeInstrumentation.ClassMethods = {
  logProcessAction(payload: Record<string, unknown>): string[] {
    return payload.view_runtime == null ? [] : [`Views: ${payload.view_runtime}ms`];
  },
};

class FakeController {
  dbRuntime: number | null = null;
  logger: { isInfo(): boolean } | null = null;
  viewRuntime: number | null = null;
  processedWith: unknown[] = [];
  declare processAction: (action: string, ...args: unknown[]) => unknown;
  declare cleanupViewRuntime: <T>(block: () => T) => T;
  declare appendInfoToPayload: (payload: Record<string, unknown>) => void;
}
include(FakeController, FakeInstrumentation);
include(FakeController, ControllerRuntime);

describe("ControllerRuntimeTest", () => {
  beforeEach(() => RuntimeRegistry.reset());

  describe("processAction", () => {
    it("resets the SQL runtime registry before action", () => {
      RuntimeRegistry.stats().sqlRuntime += 10.0;
      RuntimeRegistry.stats().queriesCount += 1;
      expect(RuntimeRegistry.stats().sqlRuntime).toBe(10.0);

      const controller = new FakeController();
      controller.processAction("index");

      expect(RuntimeRegistry.stats().sqlRuntime).toBe(0.0);
      expect(controller.processedWith).toEqual(["index"]);
    });

    it("accepts additional args without error", () => {
      const controller = new FakeController();
      controller.processAction("show", "extra", "args");
      expect(controller.processedWith).toEqual(["show", "extra", "args"]);
    });
  });

  describe("appendInfoToPayload", () => {
    it("appends db_runtime from registry to payload, over super's view_runtime", () => {
      RuntimeRegistry.stats().sqlRuntime += 7.5;
      RuntimeRegistry.stats().queriesCount += 1;
      const payload: Record<string, unknown> = {};
      const controller = new FakeController();
      controller.viewRuntime = 2.0;

      controller.appendInfoToPayload(payload);

      expect(payload["view_runtime"]).toBe(2.0);
      expect(payload["db_runtime"]).toBe(7.5);
      expect(RuntimeRegistry.stats().sqlRuntime).toBe(0.0);
    });

    it("sums controller db_runtime with registry runtime", () => {
      RuntimeRegistry.stats().sqlRuntime += 3.0;
      RuntimeRegistry.stats().queriesCount += 1;
      const payload: Record<string, unknown> = {};
      const controller = new FakeController();
      controller.dbRuntime = 4.0;

      controller.appendInfoToPayload(payload);

      expect(payload["db_runtime"]).toBe(7.0);
    });

    it("treats null db_runtime as 0", () => {
      RuntimeRegistry.stats().sqlRuntime += 2.0;
      RuntimeRegistry.stats().queriesCount += 1;
      const payload: Record<string, unknown> = {};

      new FakeController().appendInfoToPayload(payload);

      expect(payload["db_runtime"]).toBe(2.0);
    });

    it("appends queries_count to payload", () => {
      RuntimeRegistry.stats().sqlRuntime += 1.0;
      RuntimeRegistry.stats().queriesCount += 1;
      RuntimeRegistry.stats().sqlRuntime += 1.0;
      RuntimeRegistry.stats().queriesCount += 1;
      const payload: Record<string, unknown> = {};

      new FakeController().appendInfoToPayload(payload);

      expect(payload["queries_count"]).toBe(2);
    });

    it("resets counts after appending", () => {
      RuntimeRegistry.stats().sqlRuntime += 1.0;
      RuntimeRegistry.stats().queriesCount += 1;
      const payload: Record<string, unknown> = {};

      new FakeController().appendInfoToPayload(payload);

      expect(RuntimeRegistry.stats().queriesCount).toBe(0);
    });

    it("appends cached_queries_count and resets it", () => {
      RuntimeRegistry.stats().sqlRuntime += 1.0;
      RuntimeRegistry.stats().queriesCount += 1;
      RuntimeRegistry.stats().cachedQueriesCount += 1;
      RuntimeRegistry.stats().sqlRuntime += 1.0;
      RuntimeRegistry.stats().queriesCount += 1;
      RuntimeRegistry.stats().cachedQueriesCount += 1;
      const payload: Record<string, unknown> = {};

      new FakeController().appendInfoToPayload(payload);

      expect(payload["cached_queries_count"]).toBe(2);
      expect(RuntimeRegistry.stats().cachedQueriesCount).toBe(0);
    });
  });

  describe("cleanupViewRuntime", () => {
    it("yields to super when logger is absent", () => {
      RuntimeRegistry.stats().sqlRuntime += 5.0;
      RuntimeRegistry.stats().queriesCount += 1;
      expect(new FakeController().cleanupViewRuntime(() => 3.0)).toBe(3.0);
    });

    it("yields to super when logger.info returns false", () => {
      RuntimeRegistry.stats().sqlRuntime += 5.0;
      RuntimeRegistry.stats().queriesCount += 1;
      const controller = new FakeController();
      controller.logger = { isInfo: () => false };
      expect(controller.cleanupViewRuntime(() => 3.0)).toBe(3.0);
    });

    it("accumulates pre-render db_runtime when logger.info returns true", () => {
      RuntimeRegistry.stats().sqlRuntime += 6.0;
      RuntimeRegistry.stats().queriesCount += 1;
      const controller = new FakeController();
      controller.dbRuntime = 1.0;
      controller.logger = { isInfo: () => true };

      controller.cleanupViewRuntime(() => 0);

      expect(controller.dbRuntime).toBe(7.0);
      expect(RuntimeRegistry.stats().sqlRuntime).toBe(0.0);
    });

    it("subtracts the queries run inside the block from the measured runtime", () => {
      const controller = new FakeController();
      controller.logger = { isInfo: () => true };

      const result = controller.cleanupViewRuntime(() => {
        RuntimeRegistry.stats().sqlRuntime += 4.0;
        RuntimeRegistry.stats().queriesCount += 1;
        return 10.0;
      });

      expect(result).toBe(6.0);
      expect(controller.dbRuntime).toBe(4.0);
    });

    it("subtracts the queries of a block that deferred its render to a promise", async () => {
      const controller = new FakeController();
      controller.logger = { isInfo: () => true };

      const result = await controller.cleanupViewRuntime(async () => {
        await Promise.resolve();
        RuntimeRegistry.stats().sqlRuntime += 4.0;
        RuntimeRegistry.stats().queriesCount += 1;
        return 10.0;
      });

      expect(result).toBe(6.0);
      expect(controller.dbRuntime).toBe(4.0);
    });
  });

  describe("cleanupViewRuntime over overlapping queries", () => {
    const now = (): number => performance.now();
    const query = (start: number, finish: number): void =>
      Notifications.publishEvent(
        new NotificationEvent("sql.active_record", start / 1_000.0, finish / 1_000.0, "", {
          name: "User Load",
        }),
      );
    const spin = (ms: number): void => {
      const until = now() + ms;
      while (now() < until);
    };

    it("subtracts overlapping queries once", () => {
      const controller = new FakeController();
      controller.logger = { isInfo: () => true };

      const result = controller.cleanupViewRuntime(() => {
        const start = now();
        spin(5);
        for (let i = 0; i < 4; i++) query(start, start + 4);
        return 10.0;
      });

      expect(result).toBeCloseTo(6.0, 5);
      expect(controller.dbRuntime).toBeCloseTo(4.0, 5);
    });

    it("subtracts only the part of a query that ran inside the block", () => {
      const controller = new FakeController();
      controller.logger = { isInfo: () => true };
      const start = now() - 1_000;

      const result = controller.cleanupViewRuntime(() => {
        spin(2);
        query(start, now());
        return 500.0;
      });

      expect(result).toBeGreaterThan(300);
      expect(controller.dbRuntime).toBeGreaterThan(1_000);
    });

    it("is never negative", async () => {
      const controller = new FakeController();
      controller.logger = { isInfo: () => true };
      const start = now();

      const result = await controller.cleanupViewRuntime(() => {
        spin(1);
        return Benchmark.realtime(":float_millisecond", async () => {
          await Promise.all([1, 3, 5].map((ms) => sleep(ms).then(() => query(start, now()))));
        });
      });

      expect(result).toBe(0.0);
    });
  });

  describe("log_process_action", () => {
    it("appends the ActiveRecord segment over super's messages", () => {
      expect(
        logProcessAction.call(FakeController as never, {
          view_runtime: 1.0,
          db_runtime: 2.34,
          queries_count: 1,
          cached_queries_count: 3,
        }),
      ).toEqual(["Views: 1ms", "ActiveRecord: 2.3ms (1 query, 3 cached)"]);
    });

    it("pluralizes on queries_count and defaults the counts to zero", () => {
      expect(logProcessAction.call(FakeController as never, { db_runtime: 10.0 })).toEqual([
        "ActiveRecord: 10.0ms (0 queries, 0 cached)",
      ]);
    });

    it("appends nothing without a db_runtime", () => {
      expect(logProcessAction.call(FakeController as never, { view_runtime: 1.0 })).toEqual([
        "Views: 1ms",
      ]);
    });
  });

  describe("include", () => {
    it("is idempotent across a parent and its subclass", () => {
      class Parent extends FakeController {}
      class Child extends Parent {}
      include(Parent, ControllerRuntime);
      include(Child, ControllerRuntime);
      include(Child, ControllerRuntime);

      const controller = new Child();
      controller.processAction("index");
      expect(controller.processedWith).toEqual(["index"]);

      RuntimeRegistry.stats().sqlRuntime += 2.0;
      const payload: Record<string, unknown> = {};
      controller.appendInfoToPayload(payload);
      expect(payload["db_runtime"]).toBe(2.0);

      expect(
        (
          Child as unknown as { logProcessAction(payload: Record<string, unknown>): string[] }
        ).logProcessAction({
          view_runtime: 1.0,
          db_runtime: 2.0,
        }),
      ).toEqual(["Views: 1ms", "ActiveRecord: 2.0ms (0 queries, 0 cached)"]);
    });
  });
});
