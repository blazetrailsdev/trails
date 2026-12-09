import { includedModules } from "@blazetrails/ruby-compat/include";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { describe, expect, it } from "vitest";

import { Pagy } from "../lib/index.js";
import type { Options } from "../lib/index.js";
import { useTestCase } from "./helpers/models.js";
import { raised } from "./helpers/raised.js";

describe("Pagy Specs", () => {
  useTestCase();

  it("has version", () => {
    expect(Pagy.VERSION).not.toBeNull();
  });

  it("has root", () => {
    expect(Pagy.ROOT).toBeInstanceOf(Pathname);
  });

  it("has default", () => {
    expect(Pagy.DEFAULT).toBeTypeOf("object");
    expect(Pagy.DEFAULT.limit).toBe(20);
    expect(Pagy.DEFAULT.limitKey).toBe("limit");
    expect(Pagy.DEFAULT.pageKey).toBe("page");
  });

  it("has options", () => {
    expect(Pagy.OPTIONS).toBeTypeOf("object");
  });

  it("includes modules", () => {
    expect(includedModules(Pagy)).toContain(Pagy.Linkable);
    expect(includedModules(Pagy)).toContain(Pagy.HelperLoader);
    expect(includedModules({ prototype: Pagy })).toContain(Pagy.Configurable);
  });

  describe("instance methods", () => {
    const pagy = (): Pagy => new Pagy();

    it("defines identity methods", () => {
      expect(pagy().isOffset()).toBe(false);
      expect(pagy().isCountless()).toBe(false);
      expect(pagy().isCalendar()).toBe(false);
      expect(pagy().isSearch()).toBe(false);
      expect(pagy().isKeyset()).toBe(false);
      expect(pagy().isKeynav()).toBe(false);
    });
  });

  describe("protected methods", () => {
    class MockPagyClass extends Pagy {
      static override readonly DEFAULT: Readonly<Options> = Object.freeze({ val: 10 });

      constructor(opts: Options = {}) {
        super();
        this.assignOptions(opts);
      }

      check(nameMin: Record<string, number>): void {
        this.assignAndCheck(nameMin);
      }
    }

    it("merges options with defaults", () => {
      const pagy = new MockPagyClass({ page: 2 });
      expect(pagy.options.limit).toBe(20);
      expect(pagy.options.val).toBe(10);
      expect(pagy.options.page).toBe(2);
    });

    it("filters nil/empty options matching defaults", () => {
      const pagy = new MockPagyClass({ limit: null, val: "" });
      expect(pagy.options.limit).toBe(20);
      expect(pagy.options.val).toBe(10);
    });

    it("assigns and checks values", () => {
      const pagy = new MockPagyClass({ limit: 10, page: "5" });
      pagy.check({ limit: 1, page: 1 });

      expect(pagy.limit).toBe(10);
      expect(pagy.page).toBe(5);
    });

    it("raises OptionError for missing keys or invalid values", () => {
      let pagy = new MockPagyClass();
      expect(() => pagy.check({ missing: 1 })).toThrow(Pagy.OptionError);
      expect(raised(() => pagy.check({ missing: 1 })).message).toMatch(
        "expected :missing >= 1; got nil",
      );

      pagy = new MockPagyClass({ limit: 0 });
      expect(() => pagy.check({ limit: 1 })).toThrow(Pagy.OptionError);
      expect(raised(() => pagy.check({ limit: 1 })).message).toMatch("expected :limit >= 1; got 0");

      pagy = new MockPagyClass({ limit: "invalid" });
      expect(() => pagy.check({ limit: 1 })).toThrow(Pagy.OptionError);
      expect(raised(() => pagy.check({ limit: 1 })).message).toMatch(
        'expected :limit >= 1; got "invalid"',
      );

      expect(() => new MockPagyClass({ pageKey: 1 as never })).toThrow(Pagy.OptionError);
      expect(raised(() => new MockPagyClass({ pageKey: 1 as never })).message).toMatch(
        "expected :pageKey to be String; got 1",
      );
      expect(() => new MockPagyClass({ limitKey: 1 as never })).toThrow(Pagy.OptionError);
      expect(raised(() => new MockPagyClass({ limitKey: 1 as never })).message).toMatch(
        "expected :limitKey to be String; got 1",
      );
    });
  });
});
