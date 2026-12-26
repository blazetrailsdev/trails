import { camelize } from "@blazetrails/activesupport";
import { describe, expect, it, vi } from "vitest";
import { InertiaRails, Renderer } from "../../lib/index.js";
import "../test-helper.js";

describe("InertiaRails::Renderer", () => {
  for (const methodName of [
    "component",
    "configuration",
    "controller",
    "props",
    "view_data",
    "encrypt_history",
    "clear_history",
  ]) {
    it(`has a deprecated ${methodName} accessor`, async () => {
      const configuration = {
        encryptHistory: true,
        preserveBigIntegers: false,
        deepMergeSharedData: false,
        clearHistory: false,
        exposeSharedPropKeys: true,
        layout: true,
      };
      const controller = {
        inertiaConfiguration: () => configuration,
        inertiaViewAssigns: () => ({}),
        session: new Map(),
        inertiaSharedData: async () => ({}),
      };
      const request = { headers: {}, env: {} };
      const response = { headers: {}, setHeader: () => null };

      const renderer = await Renderer.new(
        "MyComponent",
        controller as never,
        request as never,
        response as never,
        () => null,
      );

      const warn = vi.spyOn(InertiaRails.deprecator(), "warn").mockReturnValue(undefined);

      void renderer[camelize(methodName, "lower") as keyof Renderer];

      expect(warn).toHaveBeenCalledWith(
        `[DEPRECATION] Accessing \`InertiaRails::Renderer#${methodName}\` is deprecated and will be removed in v4.0`,
      );
    });
  }
});
