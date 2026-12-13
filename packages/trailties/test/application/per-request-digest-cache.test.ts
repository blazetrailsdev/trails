import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LookupContext } from "@blazetrails/actionview";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { assertCalled } from "@blazetrails/activesupport/testing/method-call-assertions";
import { Methods } from "@blazetrails/rack-test";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

type Host = Generation &
  Omit<Rack, "get"> & {
    get(path: string): Promise<unknown>;
    lastResponse(): { status: number; body: string };
  };

class PerRequestDigestCacheTest extends TestCase {}
include(PerRequestDigestCacheTest, Isolation);
include(PerRequestDigestCacheTest, Methods);
registerSpecType(/^PerRequestDigestCacheTest$/, PerRequestDigestCacheTest);

describe("PerRequestDigestCacheTest", { timeout: 120_000 }, () => {
  let t: Host;

  beforeEach(async () => {
    t = new PerRequestDigestCacheTest("test") as unknown as Host;
    await t.buildApp();
    await t.addToConfig("this.config.considerAllRequestsLocal = true;");

    await t.appFile(
      "app/models/customer.ts",
      `
      import { Conversion, Naming } from "@blazetrails/activemodel";
      import { extend, include } from "@blazetrails/activesupport";
      import { Struct } from "@blazetrails/ruby-compat";

      export class Customer extends Struct.new("name", "id") {
        static {
          extend(this, Naming);
          include(this, Conversion);
        }

        cacheKey() {
          return [this.name, this.id].join("/");
        }
      }
`,
    );

    await t.appFile(
      "config/routes.ts",
      `
      import { Trails } from "@blazetrails/trailties";
      Trails.application.routes().draw(function () {
        this.resources("customers", { only: "index" });
      });
`,
    );

    await t.appFile(
      "app/controllers/customers-controller.ts",
      `
      import { ApplicationController } from "./application-controller.ts";
      import { Customer } from "../models/customer.ts";

      export class CustomersController extends ApplicationController {
        static {
          this.performCaching = true;
        }

        async index() {
          await this.render([new Customer("david", 1), new Customer("dingus", 2)]);
        }
      }
`,
    );

    await t.appFile(
      "app/views/customers/_customer.html.tse",
      `      <% await cache(customer, {}, () => { %>
        <%= customer.name %>
      <% }) %>
`,
    );

    await t.app("development");
  });

  afterEach(() => t.teardownApp());

  it("digests are reused when rendering the same template twice", async () => {
    await t.get("/customers");
    expect(t.lastResponse().status, t.lastResponse().body).toBe(200);

    const values = [...LookupContext.DetailsKey.digestCaches()[0].values()];
    expect(values).toEqual(["74a0e1351ab1a72039c998520272c863"]);
    expect(t.lastResponse().body.trim().split(/\s+/)).toEqual(["david", "dingus"]);
  });

  // PERMANENT-SKIP: CLAUDE.md, "Core extensions are not installed on native prototypes (`config.active_support.bare`)" — a framework is loaded by an ES import, so no `on_load(:action_view)` hook (action_dispatch.rb:160, action_mailer.rb:110) runs during a request.
  it.skip("template digests are cleared before a request", async () => {
    await assertCalled(LookupContext.DetailsKey, "clear", null, { times: 2 }, async () => {
      await t.get("/customers");
      expect(t.lastResponse().status).toBe(200);
    });
  });
});
