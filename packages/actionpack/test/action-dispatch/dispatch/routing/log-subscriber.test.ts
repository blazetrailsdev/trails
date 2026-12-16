/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include ActiveSupport::LogSubscriber::TestHelper`; the class/interface merge is how the mixin surfaces on the type side. */
import { afterEach, beforeEach, describe, it } from "vitest";
import { assertEqual, assertMatch } from "@blazetrails/activesupport/testing/assertions";
import {
  setup as testHelperSetup,
  TestHelper,
  type MockLogger,
} from "@blazetrails/activesupport/log-subscriber/test-helper";
import { include } from "@blazetrails/ruby-compat/include";
import { callerLocations } from "@blazetrails/activesupport";
import { ActionDispatch } from "../../../../lib/namespaces.js";
import type { Included } from "@blazetrails/ruby-compat/include";
import { LogSubscriber } from "../../../../lib/action-dispatch/log-subscriber.js";
import type { DrawCallback } from "../../../../lib/action-dispatch/routing/route-set.js";
import { IntegrationTest } from "../../../../lib/action-dispatch/testing/integration.js";
import { RoutedRackApp } from "../../../support/abstract-unit.js";

interface RoutingLogSubscriberTest extends Omit<
  Included<typeof TestHelper>,
  "setup" | "teardown"
> {}

class RoutingLogSubscriberTest extends IntegrationTest {
  declare logger: MockLogger;
  private _logs?: string[];

  static {
    include(this, TestHelper);
  }

  override setup(): void {
    testHelperSetup.call(this as never);
    LogSubscriber.attachTo("action_dispatch");
  }

  draw(block: DrawCallback): void {
    IntegrationTest.stubControllers((routes) => {
      routes.defaultUrlOptions = { host: "www.example.com" };
      routes.draw(block);
      this.app = new RoutedRackApp(routes);
    });
  }

  logs(): string[] {
    return (this._logs ??= this.logger.logged(":info"));
  }
}

describe("RoutingLogSubscriberTest", () => {
  let t: RoutingLogSubscriberTest;

  beforeEach(async ({ task }) => {
    t = new RoutingLogSubscriberTest(task.name);
    await t.beforeSetup();
    t.setup();
  });

  afterEach(() => {
    t.teardown();
  });

  it("redirect is logged", async () => {
    t.draw(function () {
      this.get("redirect", { to: this.redirect("/login") });
    });

    await t.get("/redirect");
    t.wait();

    assertEqual(2, t.logs().length);
    assertEqual("Redirected to http://www.example.com/login", t.logs()[0]);
    assertMatch(/Completed 301/, t.logs().at(-1)!);
  });

  it("verbose redirect logs", async () => {
    const here = callerLocations(0, 1)[0];
    const line = here.lineno + 5;
    ActionDispatch.verboseRedirectLogs = true;
    try {
      t.draw(function () {
        this.get("redirect", { to: this.redirect("/login") });
      });

      await t.get("/redirect");
      t.wait();

      assertEqual(3, t.logs().length);
      assertMatch(
        new RegExp(`↳ .*${`${here.path}:${line}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        t.logs()[1],
      );
    } finally {
      ActionDispatch.verboseRedirectLogs = false;
    }
  });
});
