import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { describe, it, expect } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { RouteSet } from "@blazetrails/actionpack";
import {
  ActiveSupport,
  Deprecators,
  MemoryStore,
  resetLoadHooks,
  runLoadHooks,
  TopLevel,
} from "@blazetrails/activesupport";
import { Configuration } from "../../lib/application/configuration.js";
import { runTrailtieInitializers } from "../support/trailtie-initializers.js";
import { Trailtie as BaseTrailtie } from "../../lib/trailtie.js";
import { Trailtie } from "../../lib/trailties/action-mailer.js";

describe("ActionMailer::Railtie class body", () => {
  it("pushes ActionMailer onto the shared eager-load namespace list", () => {
    expect(Trailtie.config.eagerLoadNamespaces).toContain(ActionMailer);
  });

  it("ActionMailer::Railtie is registered in the global subclasses list", () => {
    expect(BaseTrailtie.subclasses()).toContain(Trailtie);
  });

  it("starts config.action_mailer with empty preview paths", () => {
    expect(Trailtie.config.actionMailer.previewPaths).toEqual([]);
  });

  it("declares the action_mailer initializers in Rails order", () => {
    expect([...Trailtie.initializers].map((i) => i.name)).toEqual([
      "action_mailer.require_mail_unicode_tables",
      "action_mailer.deprecator",
      "action_mailer.logger",
      "action_mailer.set_configs",
      "action_mailer.set_autoload_paths",
      "action_mailer.compile_config_methods",
      "action_mailer.base",
    ]);
  });
});

describe("ActionMailer::Railtie action_mailer.set_configs", () => {
  it("waits for a cache store whose build is async", async () => {
    class SlowStore extends MemoryStore {
      protected constructor() {
        super();
      }

      static async new(): Promise<SlowStore> {
        return new SlowStore();
      }
    }
    const cache = ActiveSupport.Cache as Record<string, unknown>;
    const options = Trailtie.config.actionMailer;
    const saved = options.toH();
    const root = TopLevel.Trails!.root;
    const routes = new RouteSet();
    cache.SlowStore = SlowStore;
    resetLoadHooks();
    try {
      TopLevel.Trails!.root = () => new Pathname("/app");
      options.cacheStore = [":slow_store"];
      class SlowStoreMailer extends ActionMailer.Base {}
      await runTrailtieInitializers(Trailtie, {
        deprecators: new Deprecators(),
        routes: () => routes,
        config: new Configuration(new Pathname("/app")),
      });
      runLoadHooks("action_mailer", SlowStoreMailer);
      expect((SlowStoreMailer as unknown as { cacheStore: unknown }).cacheStore).toBeInstanceOf(
        SlowStore,
      );
    } finally {
      delete cache.SlowStore;
      TopLevel.Trails!.root = root;
      options.clear();
      options.update(saved);
      resetLoadHooks();
    }
  });
});
