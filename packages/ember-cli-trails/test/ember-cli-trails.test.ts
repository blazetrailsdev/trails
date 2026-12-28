import "./trails-helper.js";
import { describe, expect, it, vi } from "vitest";
import { EmberCli } from "@blazetrails/ember-cli-trails";

describe("EmberCli", () => {
  describe(".any?", () => {
    it("delegates to the collection of applications", () => {
      vi.spyOn(EmberCli, "apps").mockReturnValue(
        new Map(
          Object.entries({
            withFoo: { foo: true },
            witoutFoo: { foo: false },
          }),
        ) as never,
      );

      const anyWithFoo = EmberCli.isAny((options) => (options as never as { foo: boolean }).foo);

      expect(anyWithFoo).toBe(true);
    });
  });
});
