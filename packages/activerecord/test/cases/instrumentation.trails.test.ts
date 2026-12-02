import { describe, it, expect } from "vitest";

import { Notifications } from "@blazetrails/activesupport";
import type { NotificationEvent } from "@blazetrails/activesupport";
import { Base } from "../../lib/index.js";
import { StatementInvalid } from "../../lib/errors.js";
import { fixtures } from "../support/use-fixtures.js";
import "../support/canonical-model-index.js";

describe("Instrumentation exception payload (trails)", () => {
  fixtures(["books"]);

  it("sets exception and exception_object on a failed query", async () => {
    const payloads: Record<string, unknown>[] = [];
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      payloads.push(event.payload);
    });
    try {
      await expect(
        (await Base.leaseConnection()).execute("SELECT * FROM definitely_not_a_table"),
      ).rejects.toThrow();

      const failed = payloads.filter((p) => p.exception_object !== undefined);
      expect(failed).toHaveLength(1);
      const [className, message] = failed[0].exception as [string, string];
      expect(className).toBe("ActiveRecord::StatementInvalid");
      expect(message).toMatch(/definitely_not_a_table/);
      expect(failed[0].exception_object).toBeInstanceOf(StatementInvalid);
      expect((failed[0].exception_object as Error).message).toBe(message);
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("leaves exception keys unset on a successful query", async () => {
    const payloads: Record<string, unknown>[] = [];
    const subscriber = Notifications.subscribe("sql.active_record", (event: NotificationEvent) => {
      payloads.push(event.payload);
    });
    try {
      await (await Base.leaseConnection()).execute("SELECT 1");

      expect(payloads.length).toBeGreaterThan(0);
      for (const p of payloads) {
        expect(p.exception).toBeUndefined();
        expect(p.exception_object).toBeUndefined();
      }
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });
});
