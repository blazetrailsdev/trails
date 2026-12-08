import "../spec-helper.js";
import type { MiddlewareStack } from "@blazetrails/actionpack";
import { Logger } from "@blazetrails/activesupport";
import { Application } from "@blazetrails/trailties";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack } from "../../lib/index.js";
import "../../lib/attack/trailtie.js";

describe("Middleware for Rails", () => {
  let app: typeof Application;

  beforeEach(() => {
    app = class extends Application {
      static {
        Application.register(this);
        this.config.eagerLoad = false;
        this.config.logger = new Logger(null);
        this.config.cacheStore = "null-store";
      }
    };
  });

  it("is used by default", async () => {
    await app.instance().initializeBang();
    expect((app.instance().middleware as MiddlewareStack).includes(Attack)).toBeTruthy();
  });
});
