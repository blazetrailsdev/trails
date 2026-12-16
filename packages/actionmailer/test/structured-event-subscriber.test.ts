import { afterEach, beforeEach, describe, it } from "vitest";
import {
  assertEventReported,
  withDebugEventReporting,
} from "@blazetrails/activesupport/testing/event-reporter-assertions";
import { assert, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { RuntimeError } from "@blazetrails/ruby-compat";
import "../lib/structured-event-subscriber.js";
import { Base } from "../lib/base.js";
import type { MessageDelivery } from "../lib/message-delivery.js";
import { BaseMailer as BaseMailerClass } from "./support/mailers/base-mailer.js";

type Mailer<T> = T & Record<string, (...args: unknown[]) => MessageDelivery>;
const BaseMailer = BaseMailerClass as Mailer<typeof BaseMailerClass>;

class BogusDelivery {
  constructor(..._args: unknown[]) {}

  deliverBang(_mail: unknown): never {
    throw new RuntimeError("failed");
  }
}

describe("StructuredEventSubscriberTest", () => {
  let previousDeliveryMethod: typeof Base.deliveryMethod;

  beforeEach(() => {
    previousDeliveryMethod = Base.deliveryMethod;
    Base.deliveryMethod = "test";
  });

  afterEach(() => {
    Base.deliveryMethod = previousDeliveryMethod;
  });

  it("deliver is notified", async () => {
    try {
      const event = await withDebugEventReporting(() =>
        assertEventReported(
          "action_mailer.delivered",
          { payload: { messageId: "123@abc", mail: /.*/, performDeliveries: true } },
          () => BaseMailer.welcome({ messageId: "123@abc" }).deliverNow(),
        ),
      );

      assert((event!.payload as { durationMs: number }).durationMs > 0);
    } finally {
      BaseMailer.deliveries.length = 0;
    }
  });

  it("deliver message when perform deliveries is false", async () => {
    try {
      await withDebugEventReporting(() =>
        assertEventReported(
          "action_mailer.delivered",
          { payload: { messageId: "123@abc", mail: /.*/, performDeliveries: false } },
          () => BaseMailer.welcomeWithoutDeliveries({ messageId: "123@abc" }).deliverNow(),
        ),
      );
    } finally {
      BaseMailer.deliveries.length = 0;
    }
  });

  it("deliver message when exception happened", async () => {
    const previousDeliveryMethod = BaseMailer.deliveryMethod;
    BaseMailer.deliveryMethod = BogusDelivery;
    const payload = {
      messageId: "123@abc",
      mail: /.*/,
      exceptionClass: "RuntimeError",
      exceptionMessage: "failed",
    };
    try {
      await withDebugEventReporting(() =>
        assertEventReported("action_mailer.delivered", { payload }, () =>
          assertRaises([RuntimeError], {}, () =>
            BaseMailer.welcome({ messageId: "123@abc" }).deliverNow(),
          ),
        ),
      );
    } finally {
      BaseMailer.deliveryMethod = previousDeliveryMethod;
    }
  });
});
