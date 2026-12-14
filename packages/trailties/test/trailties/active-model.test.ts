import { runTrailtieInitializers } from "../support/trailtie-initializers.js";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { Trails, _resetTrailsEnv } from "../../lib/trails.js";
import { Trailtie, type ActiveModelConfig } from "../../lib/trailties/active-model.js";
import { Deprecators } from "@blazetrails/activesupport";
let deprecators: Deprecators;
let app: { deprecators: Deprecators; config: typeof Trailtie.config };
import { SecurePassword } from "@blazetrails/activemodel";
import { Error as ActiveModelError } from "@blazetrails/activemodel";

describe("RailtieTest", () => {
  beforeEach(() => {
    deprecators = new Deprecators();
    app = { deprecators, config: Trailtie.config };
    Trailtie.config.set("activeModel", {});
  });

  afterEach(() => {
    SecurePassword.minCost = false;
    ActiveModelError.i18nCustomizeFullMessage = false;
    _resetTrailsEnv();
    Trailtie.config.set("activeModel", {});
  });

  it("secure password min_cost is false in the development environment", async () => {
    Trails.env = "development";
    await runTrailtieInitializers(Trailtie, app);

    expect(SecurePassword.minCost).toBe(false);
  });

  it("secure password min_cost is true in the test environment", async () => {
    Trails.env = "test";
    await runTrailtieInitializers(Trailtie, app);

    expect(SecurePassword.minCost).toBe(true);
  });

  it("i18n customize full message defaults to false", async () => {
    await runTrailtieInitializers(Trailtie, app);

    expect(ActiveModelError.i18nCustomizeFullMessage).toBe(false);
  });

  it("i18n customize full message can be disabled", async () => {
    (Trailtie.config.get("activeModel") as ActiveModelConfig).i18nCustomizeFullMessage = false;
    await runTrailtieInitializers(Trailtie, app);

    expect(ActiveModelError.i18nCustomizeFullMessage).toBe(false);
  });

  it("i18n customize full message can be enabled", async () => {
    (Trailtie.config.get("activeModel") as ActiveModelConfig).i18nCustomizeFullMessage = true;
    await runTrailtieInitializers(Trailtie, app);

    expect(ActiveModelError.i18nCustomizeFullMessage).toBe(true);
  });
});
