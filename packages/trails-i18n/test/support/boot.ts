import { vi } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import type { Application } from "@blazetrails/trailties";

type Configure = (config: Application["config"]) => void | Promise<void>;

const ROOT = File.expandPath("../fixtures/app", import.meta.dirname);

export async function boot(configure: Configure = () => {}): Promise<Application> {
  vi.resetModules();
  await import("@blazetrails/trails-i18n");
  await import("../fixtures/engine/lib/engine.js");
  const { Application } = await import("@blazetrails/trailties");

  class App extends Application {
    static {
      Application.register(this, import.meta.dirname);
    }
  }
  const app = App.instance();
  app.config.setRoot(ROOT);
  app.config.eagerLoad = false;
  await configure(app.config);
  return app.initializeBang();
}
