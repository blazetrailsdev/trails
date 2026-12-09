import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Arguments } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

type Chain = Arguments & Record<string, (...args: unknown[]) => Chain>;

describe("Pagy::Search Specs", () => {
  useTestCase();

  describe("Arguments", () => {
    it("records the chained calls via method_missing", () => {
      const block = rbBlock(() => {});
      const args = new Pagy.Search.Arguments("model", ["term"], {}, null) as Chain;
      const chain = args.foo().bar(1, 2, { key: 3 }, block);

      expect(chain).toBe(args);
      expect(args.toAry()).toEqual([
        "model",
        ["term"],
        {},
        null,
        [
          ["foo", [], {}, null],
          ["bar", [1, 2], { key: 3 }, block],
        ],
      ]);
    });

    it("records the methods of Array and Enumerable", () => {
      const args = new Pagy.Search.Arguments("model", [], {}, null) as Chain;
      args.filter({ status: "published" }).reject({ archived: true }).sort("title");

      expect(args.toAry().at(-1)).toEqual([
        ["filter", [], { status: "published" }, null],
        ["reject", [], { archived: true }, null],
        ["sort", ["title"], {}, null],
      ]);
    });

    it("responds to missing methods except the conversion methods", () => {
      const args = new Pagy.Search.Arguments();
      expect(rbObjRespondTo(args, "anyMethod")).toBe(true);
      expect(rbObjRespondTo(args, "toStr")).toBe(false);
      expect(rbObjRespondTo(args, "toAry")).toBe(true);
      expect(() => rbFSend(args, "toStr")).toThrow(NoMethodError);
    });
  });

  describe("pagy_search method", () => {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
    interface SearchClass extends Included<typeof Pagy.Search> {}
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class SearchClass {}
    include(SearchClass, Pagy.Search);

    it("returns Arguments object populated with arguments", () => {
      const obj = new SearchClass();
      const block = rbBlock(() => {});
      const args = obj.pagySearch("term", { a: 1 }, block);

      expect(args).toBeInstanceOf(Pagy.Search.Arguments);
      expect(args.toAry()).toEqual([obj, ["term"], { a: 1 }, block, []]);
    });

    it("allows chaining", () => {
      const obj = new SearchClass();
      const args = (obj.pagySearch("term") as Chain).page(2).limit(10);

      expect(args.toAry()).toEqual([
        obj,
        ["term"],
        {},
        null,
        [
          ["page", [2], {}, null],
          ["limit", [10], {}, null],
        ],
      ]);
    });
  });
});

describe("Pagy::SearchBase Specs", () => {
  it("inherits from Offset", () => {
    expect(Object.getPrototypeOf(Pagy.SearchBase)).toBe(Pagy.Offset);
  });

  it("defines identity method", () => {
    const pagy = new Pagy.SearchBase({ count: 10 });
    expect(pagy.isSearch()).toBe(true);
    expect(pagy.isOffset()).toBe(true);
  });
});

describe("Pagy::ElasticsearchRails Specs", () => {
  it("inherits from SearchBase", () => {
    expect(Object.getPrototypeOf(Pagy.ElasticsearchTrails)).toBe(Pagy.SearchBase);
  });
});

describe("Pagy::Meilisearch Specs", () => {
  it("inherits from SearchBase", () => {
    expect(Object.getPrototypeOf(Pagy.Meilisearch)).toBe(Pagy.SearchBase);
  });

  it("overrides default options", () => {
    expect(Pagy.Meilisearch.DEFAULT.searchMethod).toBe("msSearch");
  });
});

describe("Pagy::Searchkick Specs", () => {
  it("inherits from SearchBase", () => {
    expect(Object.getPrototypeOf(Pagy.Searchkick)).toBe(Pagy.SearchBase);
  });
});
