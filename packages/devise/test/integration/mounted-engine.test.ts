import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Engine as TrailsEngine, Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";

const MyMountableEngine = { name: "MyMountableEngine" };
constSet(TopLevel, "MyMountableEngine", MyMountableEngine);

class Engine extends TrailsEngine {
  declare static routes: TrailsEngine["routes"];
  declare static call: ReturnType<TrailsEngine["routes"]>["call"];

  static {
    constSet(MyMountableEngine, "Engine", this);
    TrailsEngine.register(this, import.meta.dirname);
    this.isolateNamespace(MyMountableEngine);
  }
}

constSet(
  MyMountableEngine,
  "TestsController",
  class extends ActionController.Base {
    async index(): Promise<void> {
      await this.render({ plain: "Root test successful" });
    }

    async innerRoute(): Promise<void> {
      await this.render({ plain: "Inner route test successful" });
    }
  },
);

Engine.routes().draw(function () {
  this.get("test", { to: "tests#innerRoute" });
  this.root({ to: "tests#index" });
});

Trails.application!.routes().disableClearAndFinalize = true;

Trails.application!.routes().draw(function () {
  this.authenticate("user", () => {
    this.mount(Engine, undefined, { at: "/mountable_engine" });
  });
});

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await teardown(t);
});

describe("AuthenticatedMountedEngineTest", () => {
  it("redirects to the sign in page when not authenticated", async () => {
    await t.get("/mountable_engine");
    await t.followRedirectBang();

    t.assertResponse(":ok");
    expect(text()).toContain("You need to sign in or sign up before continuing.");
  });

  it("renders the mounted engine when authenticated", async () => {
    await t.signInAsUser();
    await t.get("/mountable_engine");

    t.assertResponse(":success");
    expect(text()).toContain("Root test successful");
  });

  it("renders a inner route of the mounted engine when authenticated", async () => {
    await t.signInAsUser();
    await t.get("/mountable_engine/test");

    t.assertResponse(":success");
    expect(text()).toContain("Inner route test successful");
  });

  it("respond properly to a non existing route of the mounted engine", async () => {
    await t.signInAsUser();

    await expect(t.get("/mountable_engine/non-existing-route")).rejects.toThrow(
      ActionController.RoutingError,
    );
  });
});
