import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { Sanitize } from "@blazetrails/sanitize";

describe("Config", () => {
  function verifyDeeplyFrozen(config: unknown): void {
    expect(Object.isFrozen(config)).toBeTruthy();

    if (isPlainHash(config)) {
      Object.values(config).forEach((v) => verifyDeeplyFrozen(v));
    } else if (config instanceof Set || Array.isArray(config)) {
      config.forEach((v: unknown) => verifyDeeplyFrozen(v));
    }
  }

  it("built-in configs should be deeply frozen", () => {
    verifyDeeplyFrozen(Sanitize.Config.DEFAULT);
    verifyDeeplyFrozen(Sanitize.Config.BASIC);
    verifyDeeplyFrozen(Sanitize.Config.RELAXED);
    verifyDeeplyFrozen(Sanitize.Config.RESTRICTED);
  });

  describe(".freeze_config", () => {
    it("should deeply freeze and return a configuration Hash", () => {
      const a = {
        one: { oneOne: [0, "1", ":a"], oneTwo: false, oneThree: new Set([":a", ":b", ":c"]) },
      };
      const b = Sanitize.Config.freezeConfig(a);

      expect(b).toBe(a);
      verifyDeeplyFrozen(a);
    });
  });

  describe(".merge", () => {
    it("should deeply merge a configuration Hash", () => {
      const a = Sanitize.Config.freezeConfig({
        one: { oneOne: [0, "1", ":a"], oneTwo: false, oneThree: new Set([":a", ":b", ":c"]) },
      });
      const b = Sanitize.Config.freezeConfig({ one: { oneTwo: true, oneThree: 3 }, two: 2 });

      const c = Sanitize.Config.merge(a, b) as { one: { oneOne: unknown } };

      expect(c).not.toBe(a);
      expect(c).not.toBe(b);

      expect(c).toEqual({
        one: {
          oneOne: [0, "1", ":a"],
          oneTwo: true,
          oneThree: 3,
        },

        two: 2,
      });

      expect(c.one).not.toBe(a.one);
      expect(c.one.oneOne).not.toBe(a.one.oneOne);
    });

    it("should raise an ArgumentError if either argument is not a Hash", () => {
      expect(() => Sanitize.Config.merge("foo" as never, {})).toThrow(ArgumentError);
      expect(() => Sanitize.Config.merge({}, "foo" as never)).toThrow(ArgumentError);
    });
  });
});
