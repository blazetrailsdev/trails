import { describe, expect, it } from "vitest";
import { Devtools } from "../../../lib/index.js";
import "../../test-helper.js";
import { withEnv } from "../../support/helper-module.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

describe("InertiaRails::Devtools::Config", () => {
  it("reads its scalar settings from the environment", async () => {
    await withEnv(
      {
        INERTIA_DEVTOOLS_ENABLED: "true",
        INERTIA_DEVTOOLS_LIMIT: "5",
        INERTIA_DEVTOOLS_STORAGE_PATH: "false",
      },
      () => {
        const config = new Devtools.Config();
        expect(config.isEnabled()).toBe(true);
        expect(config.limit).toBe(5);
        return expect(config.storagePath).toBe("false");
      },
    );
  });

  it("refuses a retention setting that is not a number", async () => {
    await withEnv({ INERTIA_DEVTOOLS_TTL: "abc" }, () =>
      expect(() => {
        new Devtools.Config();
      }).toThrow(ArgumentError),
    );
  });

  it("takes callables and lists only from code", async () => {
    await withEnv(
      { INERTIA_DEVTOOLS_AUTHORIZE: "true", INERTIA_DEVTOOLS_EXCEPT: "admin/*" },
      () => {
        const config = new Devtools.Config();
        expect(config.authorize).toBeNull();
        return expect(config.except).toEqual([]);
      },
    );
  });
});
