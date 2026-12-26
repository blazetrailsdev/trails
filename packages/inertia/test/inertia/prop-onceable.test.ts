import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { DeferProp, MergeProp, OptionalProp } from "../../lib/index.js";
import { Time } from "@blazetrails/date";

describe("InertiaRails::PropOnceable", () => {
  describe("via DeferProp", () => {
    describe("#once?", () => {
      it("defaults to false", () => {
        const propClass = DeferProp;
        const prop = new propClass(() => "value");
        expect(prop.isOnce()).toBe(false);
      });

      it("can be set to true", () => {
        const propClass = DeferProp;
        const prop = new propClass({ once: true }, () => "value");
        expect(prop.isOnce()).toBe(true);
      });

      describe("once? is independent of fresh", () => {
        it("returns true when once is true regardless of fresh", () => {
          const propClass = DeferProp;
          const prop = new propClass({ once: true, fresh: true }, () => "value");
          expect(prop.isOnce()).toBe(true);
        });

        it("returns false when once is false regardless of fresh", () => {
          const propClass = DeferProp;
          const prop = new propClass({ once: false, fresh: true }, () => "value");
          expect(prop.isOnce()).toBe(false);
        });
      });
    });

    describe("#fresh?", () => {
      it("defaults to false", () => {
        const propClass = DeferProp;
        const prop = new propClass({ once: true }, () => "value");
        expect(prop.isFresh()).toBe(false);
      });

      it("can be set to true", () => {
        const propClass = DeferProp;
        const prop = new propClass({ once: true, fresh: true }, () => "value");
        expect(prop.isFresh()).toBe(true);
      });
    });

    describe("#once_key", () => {
      it("defaults to nil", () => {
        const propClass = DeferProp;
        const prop = new propClass(() => "value");
        expect(prop.onceKey).toBeNull();
      });

      it("can be set via constructor", () => {
        const propClass = DeferProp;
        const prop = new propClass({ once: true, key: "custom" }, () => "value");
        expect(prop.onceKey).toBe("custom");
      });
    });

    describe("#once_expires_in", () => {
      it("defaults to nil", () => {
        const propClass = DeferProp;
        const prop = new propClass(() => "value");
        expect(prop.onceExpiresIn).toBeNull();
      });

      it("can be set via constructor", () => {
        const propClass = DeferProp;
        const prop = new propClass({ once: true, expiresIn: 3600 }, () => "value");
        expect(prop.onceExpiresIn).toBe(3600);
      });
    });

    describe("#expires_at", () => {
      it("returns nil without expires_in", () => {
        const freezeTime = Time.current();
        vi.spyOn(Time as any, "current").mockReturnValue(freezeTime);
        const propClass = DeferProp;
        const prop = new propClass({ once: true }, () => "value");
        expect(prop.expiresAt()).toBeNull();
      });

      it("returns expiration timestamp in milliseconds with expires_in", () => {
        const freezeTime = Time.current();
        vi.spyOn(Time as any, "current").mockReturnValue(freezeTime);
        const propClass = DeferProp;
        const prop = new propClass({ once: true, expiresIn: 3600 }, () => "value");
        const expected = Math.trunc((freezeTime.toF() + 3600) * 1000);
        expect(prop.expiresAt()).toEqual(expected);
      });
    });

    it("preserves existing DeferProp functionality", () => {
      const propClass = DeferProp;
      const prop = new propClass({ group: "custom", once: true }, () => "value");
      expect(prop.group).toBe("custom");
      expect(prop.isOnce()).toBe(true);
    });
  });

  describe("via OptionalProp", () => {
    it("supports once functionality", () => {
      const propClass = OptionalProp;
      const prop = new propClass({ once: true, key: "opt_key", expiresIn: 1800 }, () => "value");
      expect(prop.isOnce()).toBe(true);
      expect(prop.onceKey).toBe("opt_key");
      expect(prop.onceExpiresIn).toBe(1800);
    });

    it("defaults to not once", () => {
      const propClass = OptionalProp;
      const prop = new propClass(() => "value");
      expect(prop.isOnce()).toBe(false);
    });
  });

  describe("via MergeProp", () => {
    it("supports once functionality", () => {
      const propClass = MergeProp;
      const prop = new propClass({ once: true, key: "merge_key", expiresIn: 7200 }, () => "value");
      expect(prop.isOnce()).toBe(true);
      expect(prop.onceKey).toBe("merge_key");
      expect(prop.onceExpiresIn).toBe(7200);
    });

    it("preserves merge functionality", () => {
      const propClass = MergeProp;
      const prop = new propClass({ once: true }, () => "value");
      expect(prop.isMerge()).toBe(true);
      expect(prop.isOnce()).toBe(true);
    });
  });
});
