import { Logger, TopLevel } from "@blazetrails/activesupport";
import { describe, expect, it } from "vitest";

import "../lib/geared-pagination.js";

describe("Engine", () => {
  it("loads with the application, with no import of its own file", async () => {
    const { Application } = await import("@blazetrails/trailties");
    const app = class extends Application {
      static {
        Application.register(this);
        this.config.eagerLoad = false;
        this.config.logger = new Logger(null);
        this.config.cacheStore = "null-store";
      }
    };
    const loaded = () => app.instance().initializers.map((initializer) => initializer.name);

    expect(TopLevel.Trails).toBeDefined();
    await app.instance().initializeBang();
    expect(loaded()).toContain("geared_pagination");
  });
});
