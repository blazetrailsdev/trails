import { afterEach, describe, expect, it } from "vitest";
import { StrongMigrations } from "@blazetrails/strong-migrations";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";

describe("StrongMigrations.isDeveloperEnv", () => {
  const { env } = Trails;
  const rackEnv = ENV["RACK_ENV"];
  const topLevelTrails = TopLevel.Trails;

  afterEach(() => {
    Trails.env = env;
    TopLevel.Trails = topLevelTrails;
    setEnv("RACK_ENV", rackEnv);
  });

  it("reads Trails.env in an app, over RACK_ENV", () => {
    setEnv("RACK_ENV", "production");
    for (const [name, developer] of [
      ["development", true],
      ["test", true],
      ["production", false],
      ["staging", false],
    ] as const) {
      Trails.env = name;
      expect(StrongMigrations.env()).toBe(name);
      expect(StrongMigrations.isDeveloperEnv()).toBe(developer);
    }
  });

  it("reads RACK_ENV outside an app, and is production without it", () => {
    TopLevel.Trails = undefined;
    setEnv("RACK_ENV", "development");
    expect(StrongMigrations.isDeveloperEnv()).toBe(true);
    setEnv("RACK_ENV", undefined);
    expect(StrongMigrations.env()).toBe("production");
    expect(StrongMigrations.isDeveloperEnv()).toBe(false);
  });
});

describe("StrongMigrations.isCheckEnabled", () => {
  const { startAfter } = StrongMigrations;

  afterEach(() => {
    StrongMigrations.startAfter = startAfter;
    StrongMigrations.disableCheck("removeIndex");
    StrongMigrations.enableCheck("addIndex");
  });

  it("is off for a disabled check and an unknown one", () => {
    StrongMigrations.disableCheck("addIndex");
    expect(StrongMigrations.isCheckEnabled("addIndex")).toBe(false);
    expect(StrongMigrations.isCheckEnabled("unknown")).toBe(false);
  });

  it("takes the check's own startAfter over the global one", () => {
    StrongMigrations.startAfter = 100;
    expect(StrongMigrations.isCheckEnabled("addIndex", { version: 100 })).toBe(false);
    expect(StrongMigrations.isCheckEnabled("addIndex", { version: 101 })).toBe(true);
    StrongMigrations.enableCheck("removeIndex", { startAfter: 200 });
    expect(StrongMigrations.isCheckEnabled("removeIndex", { version: 200 })).toBe(false);
    expect(StrongMigrations.isCheckEnabled("removeIndex", { version: 201 })).toBe(true);
    expect(StrongMigrations.isCheckEnabled("removeIndex")).toBe(true);
  });
});
