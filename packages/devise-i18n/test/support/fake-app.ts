import { vi } from "vitest";
import type { Builder } from "@blazetrails/omniauth";
import type { Application } from "@blazetrails/trailties";

type Configure = (config: Application["config"]) => void;

export const FakeApp = {
  async start(block?: Configure): Promise<Application> {
    await import("@blazetrails/trailties/trailties/action-controller");
    await import("@blazetrails/devise-i18n");
    await import("./omniauth-twitter.js");
    const { Application } = await import("@blazetrails/trailties");
    const { Builder } = await import("@blazetrails/omniauth");

    class App extends Application {
      static {
        Application.register(this, import.meta.dirname);
      }
    }
    const app = App.instance();
    app.config.loadDefaults("7.1");
    app.config.eagerLoad = false;
    app.config.i18n.enforceAvailableLocales = false;
    app.config.middleware.use(Builder, function (this: Builder) {
      this.provider("twitter", "API_KEY", "API_SECRET");
    });

    if (block) block(app.config);

    return app.initializeBang();
  },

  async run(test: () => Promise<string>, block?: Configure): Promise<string> {
    vi.resetModules();

    await this.start(block);

    return test();
  },
};
