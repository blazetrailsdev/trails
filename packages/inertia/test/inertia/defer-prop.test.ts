import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { DeferProp } from "../../lib/index.js";
import { itBehavesLikeBaseProp } from "../support/shared-examples.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

describe("InertiaRails::DeferProp", () => {
  itBehavesLikeBaseProp(DeferProp);
  describe("#merge?", () => {
    it("is expected to be_falsy", () => {
      const prop = new DeferProp(() => "block");
      expect(prop.isMerge()).toBeFalsy();
    });

    describe("when merge is set", () => {
      it("is expected to be true", () => {
        const prop = new DeferProp({ merge: true }, () => "block");
        expect(prop.isMerge()).toBe(true);
      });
    });

    describe("when deep_merge is set", () => {
      it("is expected to be true", () => {
        const prop = new DeferProp({ deepMerge: true }, () => "block");
        expect(prop.isMerge()).toBe(true);
      });
    });

    describe("when both merge and deep_merge are set", () => {
      it("raises an ArgumentError", () => {
        expect(() => {
          new DeferProp({ merge: true, deepMerge: true }, () => "block").isMerge();
        }).toThrow(new ArgumentError("Cannot set both `deep_merge` and `merge` to true"));
      });
    });
  });

  describe("#deep_merge?", () => {
    it("is expected to be_falsy", () => {
      const prop = new DeferProp(() => "block");
      expect(prop.isDeepMerge()).toBeFalsy();
    });

    describe("when deep is true", () => {
      it("is expected to be true", () => {
        const prop = new DeferProp({ deepMerge: true }, () => "block");
        expect(prop.isDeepMerge()).toBe(true);
      });
    });
  });

  describe("#group", () => {
    it("is expected to eq('default')", () => {
      const prop = new DeferProp(() => "block");
      expect(prop.group).toBe("default");
    });

    describe("when group is set", () => {
      it("is expected to eq('custom')", () => {
        const prop = new DeferProp({ group: "custom" }, () => "block");
        expect(prop.group).toBe("custom");
      });
    });
  });

  describe("#rescue?", () => {
    it("is expected to be false", () => {
      const prop = new DeferProp(() => "block");
      expect(prop.isRescue()).toBe(false);
    });

    describe("when rescue is set", () => {
      it("is expected to be true", () => {
        const prop = new DeferProp({ rescue: true }, () => "block");
        expect(prop.isRescue()).toBe(true);
      });
    });
  });
});
