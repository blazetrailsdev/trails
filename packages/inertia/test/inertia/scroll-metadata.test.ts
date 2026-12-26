import { afterEach, describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { ScrollMetadata } from "../../lib/index.js";
import { isPlainObject } from "@blazetrails/activesupport";
import { Pagy } from "@blazetrails/pagy";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { extend } from "@blazetrails/ruby-compat/include";
import { stubConst } from "../support/stub-const.js";

function kaminari(config: { paramName: string | null }) {
  return stubConst("Kaminari", { PageScopeMethods: {}, config: () => config });
}

describe("InertiaRails::ScrollMetadata", () => {
  describe(".extract", () => {
    describe("with Kaminari adapter", () => {
      it("extracts metadata from Kaminari paginator", async () => {
        const Kaminari = kaminari({ paramName: "page" });
        const kaminariMetadata = extend(
          { prevPage: () => 1, nextPage: () => 3, currentPage: () => 2 },
          Kaminari.PageScopeMethods,
        );
        const result = await ScrollMetadata.extract(kaminariMetadata);
        expect(result).toEqual({ pageName: "page", previousPage: 1, nextPage: 3, currentPage: 2 });
      });

      it("handles nil param_name in Kaminari config", async () => {
        const Kaminari = kaminari({ paramName: null });
        const kaminariMetadata = extend(
          { prevPage: () => 1, nextPage: () => 3, currentPage: () => 2 },
          Kaminari.PageScopeMethods,
        );
        const result = await ScrollMetadata.extract(kaminariMetadata);
        expect(result).toEqual({ pageName: "page", previousPage: 1, nextPage: 3, currentPage: 2 });
      });

      it("allows options to override metadata values", async () => {
        const Kaminari = kaminari({ paramName: "page" });
        const kaminariMetadata = extend(
          { prevPage: () => 1, nextPage: () => 3, currentPage: () => 2 },
          Kaminari.PageScopeMethods,
        );
        const result = await ScrollMetadata.extract(kaminariMetadata, {
          pageName: "custom_page",
          currentPage: 5,
        });
        expect(result).toEqual({
          pageName: "custom_page",
          previousPage: 1,
          nextPage: 3,
          currentPage: 5,
        });
      });
    });

    describe("with Pagy adapter", () => {
      it("extracts metadata from Pagy paginator", async () => {
        const pagyMetadata = Object.create(Pagy.prototype, {
          options: { value: { pageKey: "page" } },
          previous: { value: 1 },
          next: { value: 3 },
          page: { value: 2 },
        });
        const result = await ScrollMetadata.extract(pagyMetadata);
        expect(result).toEqual({ pageName: "page", previousPage: 1, nextPage: 3, currentPage: 2 });
      });

      it("allows options to override metadata values", async () => {
        const pagyMetadata = Object.create(Pagy.prototype, {
          options: { value: { pageKey: "page" } },
          previous: { value: 1 },
          next: { value: 3 },
          page: { value: 2 },
        });
        const result = await ScrollMetadata.extract(pagyMetadata, {
          pageName: "items_page",
          previousPage: 0,
        });
        expect(result).toEqual({
          pageName: "items_page",
          previousPage: 0,
          nextPage: 3,
          currentPage: 2,
        });
      });
    });

    describe("with Hash adapter", () => {
      it("extracts metadata from hash", async () => {
        const hashMetadata = {
          pageName: "items",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        };
        const result = await ScrollMetadata.extract(hashMetadata);
        expect(result).toEqual({ pageName: "items", previousPage: 1, nextPage: 3, currentPage: 2 });
      });

      it("raises error when required keys are missing", async () => {
        const incompleteHash = { pageName: "items" };
        await expect(ScrollMetadata.extract(incompleteHash)).rejects.toThrow(KeyError);
      });

      it("allows options to override hash values", async () => {
        const hashMetadata = {
          pageName: "items",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        };
        const result = await ScrollMetadata.extract(hashMetadata, {
          pageName: "overridden",
          nextPage: 5,
        });
        expect(result).toEqual({
          pageName: "overridden",
          previousPage: 1,
          nextPage: 5,
          currentPage: 2,
        });
      });
    });

    describe("with unsupported metadata type", () => {
      it("raises MissingMetadataAdapterError with no options provided", async () => {
        const unsupportedMetadata = "unsupported";
        await expect(ScrollMetadata.extract(unsupportedMetadata)).rejects.toThrow(
          new ScrollMetadata.MissingMetadataAdapterError(
            "No ScrollMetadata adapter found for unsupported",
          ),
        );
      });

      it("uses options as fallback when no adapter matches", async () => {
        const unsupportedMetadata = "unsupported";
        const result = await ScrollMetadata.extract(unsupportedMetadata, {
          pageName: "fallback",
          previousPage: null,
          nextPage: null,
          currentPage: 1,
        });
        expect(result).toEqual({
          pageName: "fallback",
          previousPage: null,
          nextPage: null,
          currentPage: 1,
        });
      });

      it("raises error when insufficient options provided for unsupported type", async () => {
        const unsupportedMetadata = "unsupported";
        await expect(
          ScrollMetadata.extract(unsupportedMetadata, { pageName: "fallback" }),
        ).rejects.toThrow(
          new ScrollMetadata.MissingMetadataAdapterError(
            "No ScrollMetadata adapter found for unsupported",
          ),
        );
      });
    });

    describe("with nil metadata", () => {
      it("uses options to create props when all required options provided", async () => {
        const result = await ScrollMetadata.extract(null, {
          pageName: "nil_page",
          previousPage: null,
          nextPage: 2,
          currentPage: 1,
        });
        expect(result).toEqual({
          pageName: "nil_page",
          previousPage: null,
          nextPage: 2,
          currentPage: 1,
        });
      });

      it("raises error when insufficient options provided for nil metadata", async () => {
        await expect(ScrollMetadata.extract(null, { pageName: "partial" })).rejects.toThrow(
          new ScrollMetadata.MissingMetadataAdapterError("No ScrollMetadata adapter found for "),
        );
      });
    });
  });

  describe(".register_adapter", () => {
    afterEach(() => {
      ScrollMetadata.adapters = [
        ScrollMetadata.KaminariAdapter,
        ScrollMetadata.PagyAdapter,
        ScrollMetadata.HashAdapter,
      ].map((adapter) => new adapter());
    });
    it("registers custom adapter and gives it priority", async () => {
      class CustomAdapterClass {
        isMatch(metadata: unknown) {
          return metadata === "custom";
        }

        call(_metadata: unknown, _options: Record<string, unknown> = {}) {
          return {
            pageName: "custom_adapter",
            previousPage: null,
            nextPage: null,
            currentPage: 1,
          };
        }
      }
      ScrollMetadata.registerAdapter(CustomAdapterClass);
      const result = await ScrollMetadata.extract("custom");
      expect(result).toEqual({
        pageName: "custom_adapter",
        previousPage: null,
        nextPage: null,
        currentPage: 1,
      });
    });

    it("gives precedence to most recently registered adapters", async () => {
      class FirstAdapter {
        isMatch(metadata: unknown) {
          return isPlainObject(metadata);
        }

        call(_metadata: unknown, _options: Record<string, unknown> = {}) {
          return {
            pageName: "first_adapter",
            previousPage: null,
            nextPage: null,
            currentPage: 1,
          };
        }
      }
      class SecondAdapter {
        isMatch(metadata: unknown) {
          return isPlainObject(metadata);
        }

        call(_metadata: unknown, _options: Record<string, unknown> = {}) {
          return {
            pageName: "second_adapter",
            previousPage: null,
            nextPage: null,
            currentPage: 1,
          };
        }
      }
      ScrollMetadata.registerAdapter(FirstAdapter);
      ScrollMetadata.registerAdapter(SecondAdapter);
      const result = await ScrollMetadata.extract({});
      expect(result.pageName).toBe("second_adapter");
    });
  });

  describe("InertiaRails::ScrollMetadata::Props", () => {
    describe("#as_json", () => {
      it("converts to proper JSON format", () => {
        const props = new ScrollMetadata.Props({
          pageName: "items",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        });
        const result = props.asJson();
        expect(result).toEqual({ pageName: "items", previousPage: 1, nextPage: 3, currentPage: 2 });
      });

      it("ignores options parameter", () => {
        const props = new ScrollMetadata.Props({
          pageName: "items",
          previousPage: 1,
          nextPage: 3,
          currentPage: 2,
        });
        const result = props.asJson({ some: "options" });
        expect(result).toEqual({ pageName: "items", previousPage: 1, nextPage: 3, currentPage: 2 });
      });
    });
  });

  describe("adapter precedence", () => {
    it("tries adapters in registration order", async () => {
      vi.spyOn(ScrollMetadata.KaminariAdapter.prototype as any, "isMatch").mockReturnValue(true);
      vi.spyOn(ScrollMetadata.PagyAdapter.prototype as any, "isMatch").mockReturnValue(true);
      vi.spyOn(ScrollMetadata.HashAdapter.prototype as any, "isMatch").mockReturnValue(true);
      vi.spyOn(ScrollMetadata.KaminariAdapter.prototype as any, "call").mockReturnValue({
        pageName: "kaminari",
        previousPage: null,
        nextPage: null,
        currentPage: 1,
      });
      const result = await ScrollMetadata.extract("test");
      expect(result.pageName).toBe("kaminari");
    });
  });
});
