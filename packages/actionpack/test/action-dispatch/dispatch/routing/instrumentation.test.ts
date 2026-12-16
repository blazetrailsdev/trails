import { beforeEach, describe, expect, it } from "vitest";
import { assertNotification } from "@blazetrails/activesupport/testing/notification-assertions";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Request } from "../../../../lib/action-dispatch/http/request.js";
import type { DrawCallback } from "../../../../lib/action-dispatch/routing/route-set.js";
import { IntegrationTest } from "../../../../lib/action-dispatch/testing/integration.js";
import { RoutedRackApp } from "../../../support/abstract-unit.js";

describe("RoutingInstrumentationTest", () => {
  class RoutingInstrumentationTest extends IntegrationTest {}
  constSet(TopLevel, "RoutingInstrumentationTest", RoutingInstrumentationTest);

  let t: RoutingInstrumentationTest;
  beforeEach(({ testCase }) => {
    t = testCase as RoutingInstrumentationTest;
  });

  it("redirect is instrumented", async () => {
    draw(function () {
      this.get("redirect", { to: this.redirect("/login") });
    });

    const notification = await assertNotification(
      "redirect.action_dispatch",
      { status: 301, location: "http://www.example.com/login" },
      async () => {
        await t.get("/redirect");
      },
    );

    expect(notification.payload.request).toBeInstanceOf(Request);
  });

  function draw(block: DrawCallback): void {
    IntegrationTest.stubControllers((routes) => {
      routes.defaultUrlOptions = { host: "www.example.com" };
      routes.draw(block);
      t.app = new RoutedRackApp(routes);
    });
  }
});
