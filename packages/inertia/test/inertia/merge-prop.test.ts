import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { MergeProp } from "../../lib/index.js";
import { itBehavesLikeBaseProp } from "../support/shared-examples.js";

describe("InertiaRails::MergeProp", () => {
  itBehavesLikeBaseProp(MergeProp);
  describe("#merge?", () => {
    it("is expected to be true", () => {
      const prop = new MergeProp(() => "block");
      expect(prop.isMerge()).toBe(true);
    });
  });

  describe("#deep_merge?", () => {
    it("is expected to be false", () => {
      const prop = new MergeProp(() => "block");
      expect(prop.isDeepMerge()).toBe(false);
    });

    describe("when deep_merge is true", () => {
      it("is expected to be true", () => {
        const prop = new MergeProp({ deepMerge: true }, () => "block");
        expect(prop.isDeepMerge()).toBe(true);
      });
    });
  });

  describe("append/prepend behavior", () => {
    it("appends by default", () => {
      const prop = new MergeProp(() => []);
      expect(prop.isAppendsAtRoot()).toBe(true);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual([]);
      expect(prop.prependsAtPaths).toEqual([]);
      expect(prop.matchOn).toBeNull();
    });

    it("can be configured to prepend", () => {
      const prop = new MergeProp({ prepend: true }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(true);
      expect(prop.appendsAtPaths).toEqual([]);
      expect(prop.prependsAtPaths).toEqual([]);
      expect(prop.matchOn).toBeNull();
    });

    it("supports appending with nested merge paths", () => {
      const prop = new MergeProp({ append: "data" }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual(["data"]);
      expect(prop.prependsAtPaths).toEqual([]);
      expect(prop.matchOn).toBeNull();
    });

    it("supports appending with nested merge paths and match_on", () => {
      const prop = new MergeProp({ append: { data: "id" } }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual(["data"]);
      expect(prop.prependsAtPaths).toEqual([]);
      expect(prop.matchOn).toEqual(["data.id"]);
    });

    it("supports prepending with nested merge paths", () => {
      const prop = new MergeProp({ prepend: "data" }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual([]);
      expect(prop.prependsAtPaths).toEqual(["data"]);
      expect(prop.matchOn).toBeNull();
    });

    it("supports prepending with nested merge paths and match_on", () => {
      const prop = new MergeProp({ prepend: { data: "id" } }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual([]);
      expect(prop.prependsAtPaths).toEqual(["data"]);
      expect(prop.matchOn).toEqual(["data.id"]);
    });

    it("supports append with nested merge paths as array", () => {
      const prop = new MergeProp({ append: ["data", "items"] }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual(["data", "items"]);
      expect(prop.prependsAtPaths).toEqual([]);
      expect(prop.matchOn).toBeNull();
    });

    it("supports prepend with nested merge paths as array", () => {
      const prop = new MergeProp({ prepend: ["data", "items"] }, () => []);
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toEqual([]);
      expect(prop.prependsAtPaths).toEqual(["data", "items"]);
      expect(prop.matchOn).toBeNull();
    });

    it("supports complex mix of append and prepend with nested merge paths and match_on", () => {
      const prop = new MergeProp(
        {
          append: { data: null, users: "id", posts: null },
          prepend: { categories: null, companies: "id", comments: null },
          matchOn: ["comments.key"],
        },
        () => [],
      );
      expect(prop.isAppendsAtRoot()).toBe(false);
      expect(prop.isPrependsAtRoot()).toBe(false);
      expect(prop.appendsAtPaths).toContainExactly("data", "users", "posts");
      expect(prop.prependsAtPaths).toContainExactly("categories", "companies", "comments");
      expect(prop.matchOn).toContainExactly("comments.key", "users.id", "companies.id");
    });
  });
});
