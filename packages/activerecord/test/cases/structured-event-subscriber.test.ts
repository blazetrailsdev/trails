import { describe, expect, it } from "vitest";
import { NotificationEvent as Event } from "@blazetrails/activesupport";
import { assert, assertEqual } from "@blazetrails/activesupport/testing/assertions";
import {
  assertEventReported,
  assertNoEventReported,
  withDebugEventReporting,
} from "@blazetrails/activesupport/testing/event-reporter-assertions";
import {
  actionOnStrictLoadingViolation,
  setActionOnStrictLoadingViolation,
} from "../../lib/active-record.js";
import { Base } from "../../lib/index.js";
import { StructuredEventSubscriber } from "../../lib/structured-event-subscriber.js";
import { Binary } from "../models/binary.js";
import { Developer } from "../models/developer.js";
import { fixtures } from "../support/use-fixtures.js";

function makeEvent(duration: number, payload: Record<string, unknown>): Event {
  const event = new Event("sql.active_record", null, null, "id", payload);
  Object.defineProperty(event, "duration", { get: () => duration, configurable: true });
  return event;
}

describe("StructuredEventSubscriberTest", () => {
  fixtures(["developers"]);

  it("strict loding violation", async () => {
    await withDebugEventReporting(async () => {
      const oldAction = actionOnStrictLoadingViolation();
      setActionOnStrictLoadingViolation("log");
      try {
        const developer = (await Developer.first())!;
        developer.strictLoadingBang();

        await assertEventReported(
          "active_record.strict_loading_violation",
          { payload: { owner: "Developer", class: "AuditLog", name: "auditLogs" } },
          () => developer.auditLogs.toArray(),
        );
      } finally {
        setActionOnStrictLoadingViolation(oldAction);
      }
    });
  });

  it("schema statements are ignored", async () => {
    await withDebugEventReporting(async () => {
      const subscriber = new StructuredEventSubscriber();

      await assertNoEventReported("active_record.sql", () => {
        subscriber.sql(makeEvent(0.9, { sql: "hi mom!", name: "SCHEMA" }));
      });
    });
  });

  it("explain statements are ignored", async () => {
    await withDebugEventReporting(async () => {
      const subscriber = new StructuredEventSubscriber();

      await assertNoEventReported("active_record.sql", () => {
        subscriber.sql(makeEvent(0.9, { sql: "hi mom!", name: "EXPLAIN" }));
      });
    });
  });

  it("basic query logging", async () => {
    await withDebugEventReporting(async () => {
      const event = await assertEventReported(
        "active_record.sql",
        { payload: { name: "Developer Load", sql: /SELECT .*?FROM .?developers.?/i } },
        () => Developer.all().load(),
      );

      assert((event!.payload as { durationMs: number }).durationMs > 0);
    });
  });

  it("async query", async () => {
    await withDebugEventReporting(async () => {
      const subscriber = new StructuredEventSubscriber();

      await assertEventReported(
        "active_record.sql",
        { payload: { name: "Model Load", async: true, lockWait: 0.01 } },
        () => {
          subscriber.sql(
            makeEvent(0.9, {
              sql: "SELECT * from models",
              name: "Model Load",
              async: true,
              lock_wait: 0.01,
            }),
          );
        },
      );
    });
  });

  it("exists query logging", async () => {
    await withDebugEventReporting(async () => {
      await assertEventReported(
        "active_record.sql",
        { payload: { name: "Developer Exists?", sql: /SELECT .*?FROM .?developers.?/i } },
        () => Developer.isExists(1),
      );
    });
  });

  it("cached queries", async () => {
    await withDebugEventReporting(async () => {
      await assertEventReported(
        "active_record.sql",
        {
          payload: {
            name: "Developer Load",
            sql: /SELECT .*?FROM .?developers.?/i,
            cached: true,
          },
        },
        () =>
          Base.cache(async () => {
            await Developer.all().load();
            await Developer.all().load();
          }),
      );
    });
  });

  it("where in binds logging include attribute names", async (ctx) => {
    ctx.skip(!(await Base.leaseConnection()).preparedStatements);
    await withDebugEventReporting(async () => {
      await assertEventReported(
        "active_record.sql",
        {
          payload: {
            binds: [
              ["id", 1],
              ["id", 2],
              ["id", 3],
              ["id", 4],
              ["id", 5],
            ],
          },
        },
        () => Developer.where({ id: [1, 2, 3, 4, 5] }).load(),
      );
    });
  });

  it("binary data is not logged", async (ctx) => {
    ctx.skip(!(await Base.leaseConnection()).preparedStatements);
    await withDebugEventReporting(async () => {
      await assertEventReported(
        "active_record.sql",
        { payload: { binds: [["data", "<16 bytes of binary data>"]] } },
        () => Binary.create({ data: "some binary data" }),
      );
    });
  });

  it("binary data hash", async (ctx) => {
    ctx.skip(!(await Base.leaseConnection()).preparedStatements);
    await withDebugEventReporting(async () => {
      const event = await assertEventReported(
        "active_record.sql",
        { payload: { name: "Binary Create" } },
        () => Binary.create({ data: { ":a": 1 } }),
      );

      const [key, value] = (event!.payload as { binds: [string, unknown][] }).binds[0];

      assertEqual("data", key);
      expect(value).toMatch(/<(6|7) bytes of binary data>/);
    });
  });
});
