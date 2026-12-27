import "../test-helper.js";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import * as processAdapter from "@blazetrails/ruby-compat/process-adapter";
import { Basic } from "@blazetrails/thor/shell/basic";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Helper } from "../../lib/generators/helper.js";

const packageJsonPath = (fixtureFileName: string) =>
  new Pathname(`${import.meta.dirname}/../fixtures/package-json-files/${fixtureFileName}`);

describe("InertiaRails::Generators::Helper", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#guess_the_default_framework", () => {
    for (const [fileName, expectedFramework] of [
      ["react_package.json", "react"],
      ["svelte5_caret_package.json", "svelte"],
      ["vue_package.json", "vue"],
    ]) {
      it(`returns ${JSON.stringify(expectedFramework)} when inspect "${fileName}"`, () => {
        expect(Helper.guessTheDefaultFramework(packageJsonPath(fileName))).toBe(expectedFramework);
      });
    }

    describe("when framework cannot be determined", () => {
      it("raises an error", () => {
        vi.spyOn(processAdapter.getProcessAdapter(), "exit").mockImplementation(
          (() => undefined) as never,
        );
        const sayError = vi.spyOn(Basic.prototype, "sayError").mockImplementation(() => undefined);
        Helper.guessTheDefaultFramework(packageJsonPath("empty_package.json"));
        expect(sayError).toHaveBeenCalledWith(
          "Could not determine the Inertia.js framework you are using.",
        );
      });
    });
  });

  describe("#guess_inertia_template", () => {
    for (const [fileName, expectedTemplate] of [
      ["tailwind_package.json", "inertia_tw_templates"],
      ["empty_package.json", "inertia_templates"],
      ["missing_package.json", "inertia_templates"],
    ]) {
      it(`returns ${JSON.stringify(expectedTemplate)} when inspect "${fileName}"`, () => {
        expect(Helper.guessInertiaTemplate(packageJsonPath(fileName))).toBe(expectedTemplate);
      });
    }
  });
});
