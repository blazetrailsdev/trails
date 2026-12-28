import "./trails-helper.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Helpers } from "@blazetrails/ember-cli-trails/helpers";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";

describe("EmberCli::Helpers", () => {
  afterEach(() => {
    setEnv("EMBER_ENV", null);
  });

  describe(".current_environment", () => {
    describe("when EMBER_ENV is set", () => {
      it("returns the value of EMBER_ENV", () => {
        setEnv("EMBER_ENV", "staging");

        const currentEnvironment = Helpers.currentEnvironment();

        expect(currentEnvironment).toBe("staging");
      });
    });

    describe("when test", () => {
      it("returns test", () => {
        stubTrailsEnv("test");

        const currentEnvironment = Helpers.currentEnvironment();

        expect(currentEnvironment).toBe("test");
      });
    });

    describe("when development", () => {
      it("returns development", () => {
        stubTrailsEnv("development");

        const currentEnvironment = Helpers.currentEnvironment();

        expect(currentEnvironment).toBe("development");
      });
    });

    describe("when anything else", () => {
      it("returns production", () => {
        stubTrailsEnv("staging");

        const currentEnvironment = Helpers.currentEnvironment();

        expect(currentEnvironment).toBe("production");
      });
    });
  });

  function stubTrailsEnv(env: string): void {
    vi.spyOn(TopLevel.Trails!, "env", "get").mockReturnValue(env as never);
  }
});
