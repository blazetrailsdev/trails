import { afterEach, beforeEach, describe, it } from "vitest";
import { assert } from "@blazetrails/activesupport/testing/assertions";
import { assertEventReported } from "@blazetrails/activesupport/testing/event-reporter-assertions";
import "../../../lib/action-dispatch/structured-event-subscriber.js";
import type { DrawCallback } from "../../../lib/action-dispatch/routing/route-set.js";
import { IntegrationTest } from "../../../lib/action-dispatch/testing/integration.js";
import { RoutedRackApp } from "../../support/abstract-unit.js";

class StructuredEventSubscriberTest extends IntegrationTest {
  draw(block: DrawCallback): void {
    IntegrationTest.stubControllers((routes) => {
      routes.defaultUrlOptions = { host: "www.example.com" };
      routes.draw(block);
      this.app = new RoutedRackApp(routes);
    });
  }
}

describe("StructuredEventSubscriberTest", () => {
  let t: StructuredEventSubscriberTest;

  beforeEach(async ({ task }) => {
    t = new StructuredEventSubscriberTest(task.name);
    await t.beforeSetup();
  });

  afterEach(() => {
    t.teardown();
  });

  it("redirect is reported as structured event", async () => {
    t.draw(function () {
      this.get("redirect", { to: this.redirect("/login") });
    });

    const event = await assertEventReported(
      "action_dispatch.redirect",
      {
        payload: {
          location: "http://www.example.com/login",
          status: 301,
          statusName: "Moved Permanently",
        },
      },
      async () => {
        await t.get("/redirect");
      },
    );

    assert(typeof (event!.payload as { durationMs: unknown }).durationMs === "number");
  });

  it("redirect with custom status is reported correctly", async () => {
    t.draw(function () {
      this.get("redirect", { to: this.redirect("/moved", { status: 302 }) });
    });

    await assertEventReported(
      "action_dispatch.redirect",
      {
        payload: {
          location: "http://www.example.com/moved",
          status: 302,
          statusName: "Found",
        },
      },
      async () => {
        await t.get("/redirect");
      },
    );
  });
});
