import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { DeferProp, ScrollMetadata, ScrollProp } from "../../lib/index.js";
import { itBehavesLikeBaseProp } from "../support/shared-examples.js";
import { Kaminari } from "@blazetrails/kaminari";
import { Pagy } from "@blazetrails/pagy";

describe("InertiaRails::ScrollProp", () => {
  itBehavesLikeBaseProp(ScrollProp);
  describe("#metadata", () => {
    it("resolves metadata from Pagy paginator", async () => {
      const collection = Array.from({ length: 100 }, (_, i) => `item${i}`);
      const pagy = new Pagy.Offset({ count: collection.length, page: 1, items: 20 });
      const prop = new ScrollProp({ metadata: pagy }, () => collection);
      const metadata = await prop.metadata();
      expect(metadata).toEqual({
        pageName: "page",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      });
    });

    it("resolves metadata from Kaminari paginator", async () => {
      const items = Array.from({ length: 100 }, (_, i) => `item${i}`);
      const collection = Kaminari.paginateArray(items).page(1).per(20);
      const prop = new ScrollProp({ metadata: collection }, () => collection);
      const metadata = await prop.metadata();
      const anotherProp = new ScrollProp(
        { metadata: collection, pageName: "another_pagination" },
        () => collection,
      );
      const anotherMetadata = await anotherProp.metadata();
      expect(metadata).toEqual({
        pageName: "page",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      });
      expect(anotherMetadata).toEqual({
        pageName: "another_pagination",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      });
    });

    it("resolves custom metadata from provider hash", async () => {
      const provider = { pageName: "custom_page", previousPage: 1, nextPage: 3, currentPage: 2 };
      const prop = new ScrollProp({ metadata: provider }, () => ["item1", "item2"]);
      const metadata = await prop.metadata();
      expect(metadata).toEqual({
        pageName: "custom_page",
        previousPage: 1,
        nextPage: 3,
        currentPage: 2,
      });
    });
  });

  describe("#with_merge_intent", () => {
    it("leaves the original prop unchanged", () => {
      const prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
      prop.withMergeIntent("prepend");
      prop.withMergeIntent("append");
      expect(prop.appendsAtPaths).toBeEmpty();
      expect(prop.prependsAtPaths).toBeEmpty();
    });

    it("defaults to appending when no intent is given", () => {
      let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
      prop = prop.withMergeIntent(null);
      expect(prop.appendsAtPaths).toContain("data");
      expect(prop.prependsAtPaths).toBeEmpty();
    });

    describe('when merge intent is "append"', () => {
      it("appends", () => {
        let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent("append");
        expect(prop.appendsAtPaths).toContain("data");
        expect(prop.prependsAtPaths).toBeEmpty();
      });
    });

    describe('when merge intent is "prepend"', () => {
      it("prepends at root", () => {
        let prop = new ScrollProp(() => ["item1", "item2"]);
        prop = prop.withMergeIntent("prepend");
        expect(prop.prependsAtPaths).toBeEmpty();
        expect(prop.appendsAtPaths).toBeEmpty();
        expect(prop.isAppendsAtRoot()).toBe(false);
        expect(prop.isPrependsAtRoot()).toBe(true);
      });
    });

    describe("with custom wrapper key", () => {
      it("prepends to the wrapper key", () => {
        let prop = new ScrollProp({ wrapper: "items" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent("prepend");
        expect(prop.prependsAtPaths).toContain("items");
        expect(prop.appendsAtPaths).toBeEmpty();
        expect(prop.isAppendsAtRoot()).toBe(false);
        expect(prop.isPrependsAtRoot()).toBe(false);
      });
    });
  });

  describe("#merge?", () => {
    it("always returns true", () => {
      const prop = new ScrollProp(() => ["item1", "item2"]);
      expect(prop.isMerge()).toBe(true);
    });
  });

  describe("#deferred?", () => {
    it("defaults to false", () => {
      const prop = new ScrollProp(() => ["item1", "item2"]);
      expect(prop.isDeferred()).toBe(false);
    });

    it("returns true when defer: true", () => {
      const prop = new ScrollProp({ defer: true }, () => ["item1", "item2"]);
      expect(prop.isDeferred()).toBe(true);
    });
  });

  describe("#group", () => {
    it("defaults to the DeferProp default group", () => {
      const prop = new ScrollProp({ defer: true }, () => ["item1", "item2"]);
      expect(prop.group).toEqual(DeferProp.DEFAULT_GROUP);
    });

    it("accepts a custom group", () => {
      const prop = new ScrollProp({ defer: true, group: "custom" }, () => ["item1", "item2"]);
      expect(prop.group).toBe("custom");
    });
  });

  describe("#metadata with defer options", () => {
    it("does not leak defer and group into metadata options", async () => {
      const metadata = { pageName: "page", previousPage: null, nextPage: 2, currentPage: 1 };
      const prop = new ScrollProp({ metadata: metadata, defer: true, group: "custom" }, () => [
        "item1",
        "item2",
      ]);
      const result = await prop.metadata();
      expect(result).toEqual({ pageName: "page", previousPage: null, nextPage: 2, currentPage: 1 });
    });
  });

  describe("edge cases", () => {
    describe("with nil wrapper handling", () => {
      it("does not configure merge intent when wrapper is nil", () => {
        let prop = new ScrollProp({ wrapper: null }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent(null);
        expect(prop.appendsAtPaths).toBeEmpty();
        expect(prop.prependsAtPaths).toBeEmpty();
      });
    });

    describe("with invalid metadata types", () => {
      it("raises MissingMetadataAdapterError for unsupported metadata", async () => {
        const prop = new ScrollProp({ metadata: "unsupported_type" }, () => ["item1", "item2"]);
        await expect(prop.metadata()).rejects.toThrow(
          new ScrollMetadata.MissingMetadataAdapterError(
            "No ScrollMetadata adapter found for unsupported_type",
          ),
        );
      });

      it("raises MissingMetadataAdapterError for custom objects", async () => {
        const customObject = new (class {})();
        const prop = new ScrollProp({ metadata: customObject }, () => ["item1", "item2"]);
        await expect(prop.metadata()).rejects.toThrow(ScrollMetadata.MissingMetadataAdapterError);
      });

      it("uses options as fallback when metadata is unsupported", async () => {
        const prop = new ScrollProp(
          {
            metadata: "unsupported",
            pageName: "fallback",
            previousPage: null,
            nextPage: 2,
            currentPage: 1,
          },
          () => ["item1", "item2"],
        );
        const result = await prop.metadata();
        expect(result).toEqual({
          pageName: "fallback",
          previousPage: null,
          nextPage: 2,
          currentPage: 1,
        });
      });
    });

    describe("with malformed intent values", () => {
      it("defaults to append with unexpected value", () => {
        let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent("invalid_value");
        expect(prop.appendsAtPaths).toContain("data");
        expect(prop.prependsAtPaths).toBeEmpty();
      });

      it("defaults to append with empty value", () => {
        let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent("");
        expect(prop.appendsAtPaths).toContain("data");
        expect(prop.prependsAtPaths).toBeEmpty();
      });

      it("defaults to append with nil value", () => {
        let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent(null);
        expect(prop.appendsAtPaths).toContain("data");
        expect(prop.prependsAtPaths).toBeEmpty();
      });

      it("handles case sensitivity correctly", () => {
        let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent("PREPEND");
        expect(prop.appendsAtPaths).toContain("data");
        expect(prop.prependsAtPaths).toBeEmpty();
      });

      it("handles prepend with correct case", () => {
        let prop = new ScrollProp({ wrapper: "data" }, () => ["item1", "item2"]);
        prop = prop.withMergeIntent("prepend");
        expect(prop.prependsAtPaths).toContain("data");
        expect(prop.appendsAtPaths).toBeEmpty();
      });
    });

    describe("with metadata options precedence", () => {
      it("allows page_name override", async () => {
        const hashMetadata = {
          pageName: "original",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        };
        const prop = new ScrollProp({ metadata: hashMetadata, pageName: "overridden" }, () => [
          "item1",
          "item2",
        ]);
        const result = await prop.metadata();
        expect(result.pageName).toBe("overridden");
        expect(result.currentPage).toBe(2);
      });

      it("allows multiple options override", async () => {
        const hashMetadata = {
          pageName: "original",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        };
        const prop = new ScrollProp(
          { metadata: hashMetadata, pageName: "custom_page", currentPage: 5, nextPage: 6 },
          () => ["item1", "item2"],
        );
        const result = await prop.metadata();
        expect(result).toEqual({
          pageName: "custom_page",
          previousPage: 1,
          nextPage: 6,
          currentPage: 5,
        });
      });

      it("preserves original metadata when no options provided", async () => {
        const hashMetadata = {
          pageName: "original",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        };
        const prop = new ScrollProp({ metadata: hashMetadata }, () => ["item1", "item2"]);
        const result = await prop.metadata();
        expect(result).toEqual({
          pageName: "original",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        });
      });
    });

    describe("without metadata", () => {
      it("handles nil metadata with options", async () => {
        const prop = new ScrollProp(
          {
            metadata: null,
            pageName: "no_metadata",
            previousPage: null,
            nextPage: 2,
            currentPage: 1,
          },
          () => ["item1", "item2"],
        );
        const result = await prop.metadata();
        expect(result).toEqual({
          pageName: "no_metadata",
          previousPage: null,
          nextPage: 2,
          currentPage: 1,
        });
      });

      it("raises error when metadata is nil and insufficient options", async () => {
        const prop = new ScrollProp({ metadata: null, pageName: "incomplete" }, () => [
          "item1",
          "item2",
        ]);
        await expect(prop.metadata()).rejects.toThrow(
          new ScrollMetadata.MissingMetadataAdapterError("No ScrollMetadata adapter found for "),
        );
      });
    });
  });
});
