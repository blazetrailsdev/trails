import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  ActiveSupport,
  Deprecators,
  MemoryStore,
  resetLoadHooks,
  runLoadHooks,
} from "@blazetrails/activesupport";
import { ActionController, Request, Response, RouteSet } from "@blazetrails/actionpack";
import { TestSession } from "@blazetrails/actionpack/testing";
import { runTrailtieInitializers } from "../support/trailtie-initializers.js";
import { Configuration } from "../../lib/application/configuration.js";
import { Trailtie, type ActionControllerConfig } from "../../lib/trailties/action-controller.js";

let app: {
  deprecators: Deprecators;
  routes(): RouteSet;
  helpersPaths(): Promise<string[]>;
  config: Configuration;
};
let savedConfig: ActionControllerConfig;

beforeEach(() => {
  resetLoadHooks();
  const routes = new RouteSet();
  app = {
    deprecators: new Deprecators(),
    routes: () => routes,
    async helpersPaths() {
      return this.config.helpersPaths;
    },
    config: Object.assign(new Configuration(new Pathname("/app")), { helpersPaths: [] }),
  };
  savedConfig = structuredClone(Trailtie.config.get("actionController") as ActionControllerConfig);
});

afterEach(() => {
  Trailtie.config.set("actionController", savedConfig);
  resetLoadHooks();
});

describe("ActionController::Railtie action_controller.set_configs", () => {
  it("set_configs wraps JSON parameters when wrapParametersByDefault is on", async () => {
    (Trailtie.config.get("actionController") as ActionControllerConfig).wrapParametersByDefault =
      true;
    class WrappedController extends ActionController.Base {}
    await runTrailtieInitializers(Trailtie, app);
    runLoadHooks("action_controller", WrappedController);
    expect(WrappedController._wrapperOptions.format).toEqual([":json"]);
  });

  it("set_configs raises on an option key ActionController::Base does not answer", async () => {
    (Trailtie.config.get("actionController") as Record<string, unknown>).notAnOption = true;
    class InvalidOptionController extends ActionController.Base {}
    await runTrailtieInitializers(Trailtie, app);
    expect(() => runLoadHooks("action_controller", InvalidOptionController)).toThrow(
      "Invalid option key: notAnOption=",
    );
  });

  it("set_configs leaves parameter wrapping off when wrapParametersByDefault is off", async () => {
    class UnwrappedController extends ActionController.Base {}
    await runTrailtieInitializers(Trailtie, app);
    runLoadHooks("action_controller", UnwrappedController);
    expect(UnwrappedController._wrapperOptions.format).toEqual([]);
  });

  it("set_configs waits for a cache store whose build is async", async () => {
    class SlowStore extends MemoryStore {
      protected constructor() {
        super();
      }

      static async new(): Promise<SlowStore> {
        return new SlowStore();
      }
    }
    const cache = ActiveSupport.Cache as Record<string, unknown>;
    cache.SlowStore = SlowStore;
    try {
      (Trailtie.config.get("actionController") as ActionControllerConfig).cacheStore = [
        ":slow_store",
      ];
      class SlowStoreController extends ActionController.Base {}
      await runTrailtieInitializers(Trailtie, app);
      runLoadHooks("action_controller", SlowStoreController);
      expect((SlowStoreController as unknown as { cacheStore: unknown }).cacheStore).toBeInstanceOf(
        SlowStore,
      );
    } finally {
      delete cache.SlowStore;
    }
  });

  it("set_configs seeds the public asset dirs, asset host and relative url root from the app", async () => {
    app.config.assetHost = "http://assets.example.com";
    app.config.relativeUrlRoot = "/blog";
    class AssetController extends ActionController.Base {}
    await runTrailtieInitializers(Trailtie, app);
    runLoadHooks("action_controller", AssetController);
    const config = (AssetController as unknown as { config(): Record<string, unknown> }).config();
    expect(config.javascriptsDir).toBe("/app/public/javascripts");
    expect(config.stylesheetsDir).toBe("/app/public/stylesheets");
    expect(config.assetHost).toBe("http://assets.example.com");
    expect(config.relativeUrlRoot).toBe("/blog");
  });
});

describe("ActionController::Railtie action_controller.request_forgery_protection", () => {
  class PostsController extends ActionController.Base {
    async create() {
      await this.head(":created");
    }
  }

  async function postWithoutToken(...hooks: string[]): Promise<PostsController> {
    class Controller extends PostsController {}
    await runTrailtieInitializers(Trailtie, app);
    for (const hook of hooks) runLoadHooks(hook, Controller);
    const controller = new Controller();
    const request = new Request({
      REQUEST_METHOD: "POST",
      PATH_INFO: "/posts",
      HTTP_HOST: "localhost",
      "rack.session": new TestSession(),
    });
    await controller.dispatch("create", request, await Response.new());
    return controller;
  }

  it("protects from forgery with exception when defaultProtectFromForgery is set", async () => {
    (Trailtie.config.get("actionController") as ActionControllerConfig).defaultProtectFromForgery =
      true;
    await expect(postWithoutToken("action_controller_base")).rejects.toThrow(
      ActionController.InvalidAuthenticityToken,
    );
  });

  it("leaves forgery protection off when defaultProtectFromForgery is unset", async () => {
    expect((await postWithoutToken("action_controller_base")).status).toBe(201);
  });

  it("set_configs hands allowForgeryProtection to the controller", async () => {
    const config = Trailtie.config.get("actionController") as ActionControllerConfig;
    config.defaultProtectFromForgery = true;
    config.allowForgeryProtection = false;
    const controller = await postWithoutToken("action_controller", "action_controller_base");
    expect(controller.status).toBe(201);
  });
});

describe("ActionController::Railtie action_controller.openapi_drift_check", () => {
  it("raises on an openapiDriftCheck value that is not true, log or raise", async () => {
    app.config.actionController.openapiDriftCheck = "warn" as never;
    await expect(runTrailtieInitializers(Trailtie, app)).rejects.toThrow(
      'Invalid openapiDriftCheck: warn. Valid values are true, "log" and "raise".',
    );
  });
});
