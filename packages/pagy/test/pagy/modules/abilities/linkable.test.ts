import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { URI } from "@blazetrails/ruby-compat/uri";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Options, Params } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { assertUrlEqual } from "../../../helpers/url-assertions.js";

describe("Pagy::Linkable Specs", () => {
  useTestCase();

  describe("QueryUtils", () => {
    const utils = Pagy.Linkable.QueryUtils;

    it("escapes strings", () => {
      expect(utils.escape("a b")).toBe("a+b");
      expect(utils.escape("/?&")).toBe("%2F%3F%26");
      expect(utils.escape("a*b~c")).toBe("a*b%7Ec");
      expect(utils.escape("café")).toBe("caf%C3%A9");
      expect(utils.escape("alice")).toBe("alice");
      expect(utils.escape(42)).toBe("42");
      expect(utils.escape(new Uint8Array([0xff]))).toBe("%FF");
    });

    it("escapes like URI.encode_www_form_component", () => {
      for (const value of [null, "", "*", new Uint8Array([0x61, 0x2a, 0xff]), "\0 🙂"]) {
        const expected = URI.encodeWwwFormComponent(value);
        const escaped = utils.escape(value);
        expect(escaped).toBe(expected);
      }
    });

    it("escapes random strings like URI.encode_www_form_component", () => {
      let seed = 42;
      const rand = (max: number): number => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % (max + 1);
      };
      const alphabet = [
        ..."abcdefghijklmnopqrstuvwxyz0123456789",
        ..." !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~",
        "é",
        "€",
        "日",
        "🙂",
        "\0",
      ];
      const strings: (string | Uint8Array)[] = Array.from({ length: 3000 }, () =>
        Array.from({ length: rand(12) }, () => alphabet[rand(alphabet.length - 1)]).join(""),
      );
      strings.push(
        ...Array.from(
          { length: 500 },
          () => new Uint8Array(Array.from({ length: rand(8) }, () => rand(255))),
        ),
      );
      for (const string of strings) {
        const expected = URI.encodeWwwFormComponent(string);
        const escaped = utils.escape(string);
        expect(escaped).toBe(expected);
      }
    });

    it("builds simple queries", () => {
      expect(utils.buildNestedQuery({ a: 1, b: "c" })).toBe("a=1&b=c");
    });

    it("builds nested queries", () => {
      const hash = { a: { b: 1 }, c: [2, 3] };
      expect(utils.buildNestedQuery(hash)).toBe("a%5Bb%5D=1&c%5B%5D=2&c%5B%5D=3");
    });

    it("ignores empty hashes in recursion", () => {
      expect(utils.buildNestedQuery({ a: {} })).toBe("");
      expect(utils.buildNestedQuery({ a: { b: {} } })).toBe("");
      expect(utils.buildNestedQuery({ a: 1, b: {} })).toBe("a=1");
    });

    it("handles nil values", () => {
      expect(utils.buildNestedQuery({ a: null })).toBe("a");
      expect(utils.buildNestedQuery({ a: { b: null } })).toBe("a%5Bb%5D");
    });

    it("handles EscapedValue without escaping", () => {
      let val = new Pagy.EscapedValue("PAGE");
      expect(utils.buildNestedQuery({ page: val })).toBe("page=PAGE");
      val = new Pagy.EscapedValue("P & L");
      expect(utils.buildNestedQuery({ a: val })).toBe("a=P & L");
    });

    it("raises argument error for non-hash root", () => {
      expect(() => utils.buildNestedQuery("string")).toThrow(ArgumentError);
    });
  });

  describe("instance methods", () => {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
    interface LinkableClass extends Included<typeof Pagy.Linkable> {}
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class LinkableClass {
      _request: { params: Params; path: string; baseUrl: string };
      _options: Options;

      constructor({
        requestParams = {},
        requestPath = "/foo",
        options = {},
      }: { requestParams?: Params; requestPath?: string; options?: Options } = {}) {
        this._request = { params: requestParams, path: requestPath, baseUrl: "http://example.com" };
        this._options = { pageKey: "page", limitKey: "limit", limit: 20, ...options };
      }

      callComposePageUrl(page: unknown, opts: Options = {}): string {
        return this.composePageUrl(page, opts);
      }
    }
    include(LinkableClass, Pagy.Linkable);

    it("generates basic url", () => {
      const subject = new LinkableClass({ requestParams: { a: "b" } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/foo?a=b&page=2", url);
    });

    it("overrides parameters", () => {
      const subject = new LinkableClass({ requestParams: { page: "1" } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/foo?page=2", url);
    });

    it("handles entity parameters", () => {
      const subject = new LinkableClass({ requestParams: { a: "1", not_a: "&not" } });
      const url = subject.callComposePageUrl(2);
      expect(url).toBe("/foo?a=1&not_a=%26not&page=2");
      assertUrlEqual("/foo?a=1&not_a=%26not&page=2", url);
    });

    it("handles root_key (nested params)", () => {
      const subject = new LinkableClass({ options: { rootKey: "search" } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/foo?search%5Bpage%5D=2", url);
    });

    it("handles root_key with existing nested params (hits clone)", () => {
      const subject = new LinkableClass({
        requestParams: { search: { term: "foo" } },
        options: { rootKey: "search" },
      });
      const url = subject.callComposePageUrl(3);
      assertUrlEqual("/foo?search%5Bterm%5D=foo&search%5Bpage%5D=3", url);
    });

    it("does not modify original params with root_key", () => {
      const params = { search: { term: "foo" } };
      const subject = new LinkableClass({ requestParams: params, options: { rootKey: "search" } });
      subject.callComposePageUrl(3);
      expect(params.search).toEqual({ term: "foo" });
    });

    it("handles absolute urls", () => {
      const subject = new LinkableClass({ options: { absolute: true } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("http://example.com/foo?page=2", url);
    });

    it("handles fragments", () => {
      const subject = new LinkableClass({ options: { fragment: "#target" } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/foo?page=2#target", url);
    });

    it("handles custom path", () => {
      const subject = new LinkableClass({ options: { path: "/bar" } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/bar?page=2", url);
    });

    it("supports querify proc to modify params", () => {
      const querify = (params: Params) => delete params.a;
      const subject = new LinkableClass({
        requestParams: { a: "b", c: "d" },
        options: { querify },
      });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/foo?c=d&page=2", url);
    });

    it("handles client_limit", () => {
      const subject = new LinkableClass({ options: { clientLimit: 50, limit: 10 } });
      const url = subject.callComposePageUrl(2);
      assertUrlEqual("/foo?limit=10&page=2", url);
    });
  });
});
