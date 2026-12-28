import type {} from "@blazetrails/vitest-matchers";
import type { Mash } from "@blazetrails/hashie/mash.js";
import { Utils } from "@blazetrails/rack";
import { Hash, hashAref, keys } from "@blazetrails/ruby-compat/hash";
import { extend } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HttpResponse } from "../lib/response.js";
import { OAuth2, SnakyHash } from "../lib/oauth2.js";
import type { HashKlass } from "./snaky-hash/support/a-serialized-hash.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a parsed document, read by key
type Params = Record<string, any>;
type Registry = { _parsers: object; _contentTypes: object };

const { Response } = OAuth2;
const HTML = "<!DOCTYPE html><html><head></head><body></body></html>";
const double = (contentType: string, body: unknown): HttpResponse => ({
  headers: { "Content-Type": contentType },
  status: 200,
  body,
});
const key = (hash: object, value: unknown): string | undefined =>
  // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which keys dispatches
  keys(hash as Params).find((k) => hashAref(hash, k) === value);

describe("OAuth2::Response", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#initialize", () => {
    it("returns the status, headers and body", () => {
      const headers = { foo: "bar" };
      const subject = new Response({ status: 200, headers, body: "foo" });
      expect(subject.headers()).toEqual(headers);
      expect(subject.status()).toBe(200);
      expect(subject.body()).toBe("foo");
    });
  });

  describe(".register_parser", () => {
    const response = double("application/foo-bar", "baz");

    beforeEach(() => {
      Response.registerParser(
        "foobar",
        ["application/foo-bar"],
        (body: string) => `foobar ${body}`,
      );
    });

    it("adds to the content types and parsers", () => {
      const { _parsers: parsers, _contentTypes: contentTypes } = Response as unknown as Registry;
      expect(Object.keys(parsers)).toContain("foobar");
      expect(Object.keys(contentTypes)).toContain("application/foo-bar");
    });

    it("is able to parse that content type automatically", () => {
      expect(new Response(response).parsed()).toBe("foobar baz");
    });
  });

  describe("#content_type", () => {
    const subject = (headers: unknown) =>
      new Response({ status: 200, headers: headers as object, body: "foo" });

    describe("when headers are blank", () => {
      it("returns nil", () => {
        expect(subject(null).contentType()).toBeNull();
      });
    });

    describe("when content-type is not present", () => {
      it("returns empty string", () => {
        expect(subject({ "a fuzzy": "fuzzer" }).contentType()).toBe("");
      });
    });

    describe("when content-type is present", () => {
      it("returns the content type header contents", () => {
        expect(subject({ "Content-Type": "application/x-www-form-urlencoded" }).contentType()).toBe(
          "application/x-www-form-urlencoded",
        );
      });
    });
  });

  describe("#parsed", () => {
    const itBehavesLikeParsingJSONLike = (contentType: string): void => {
      const parsed = () =>
        new Response(
          double(
            contentType,
            JSON.generate({
              foo: "bar",
              answer: 42,
              krill: null,
              zero: 0,
              malign: false,
              shine: true,
            }),
          ),
        ).parsed() as Mash;

      it("has num keys", () => {
        expect(keys(parsed() as never).length).toBe(6);
      });

      it("parses string", () => {
        expect(parsed().get("foo")).toBe("bar");
        expect(key(parsed(), "bar")).toBe("foo");
      });

      it("parses non-zero number", () => {
        expect(parsed().get("answer")).toBe(42);
        expect(key(parsed(), 42)).toBe("answer");
      });

      it("parses nil as NilClass", () => {
        expect(parsed().get("krill")).toBeNull();
        expect(key(parsed(), null)).toBe("krill");
      });

      it("parses zero as number", () => {
        expect(parsed().get("zero")).toBe(0);
        expect(key(parsed(), 0)).toBe("zero");
      });

      it("parses false as FalseClass", () => {
        expect(parsed().get("malign")).toBe(false);
        expect(key(parsed(), false)).toBe("malign");
      });

      it("parses false as TrueClass", () => {
        expect(parsed().get("shine")).toBe(true);
        expect(key(parsed(), true)).toBe("shine");
      });
    };

    describe("when application/json", () => {
      itBehavesLikeParsingJSONLike("application/json");
    });

    describe("when application/Json", () => {
      itBehavesLikeParsingJSONLike("application/Json");
    });

    describe("when application/hal+json", () => {
      itBehavesLikeParsingJSONLike("application/hal+json");
    });

    describe("when application/x-www-form-urlencoded", () => {
      const parsed = () =>
        new Response(
          double(
            "application/x-www-form-urlencoded",
            "foo=bar&answer=42&krill=&zero=0&malign=false&shine=true",
          ),
        ).parsed() as Mash;

      it("has num keys", () => {
        expect(keys(parsed() as never).length).toBe(6);
      });

      it("parses string", () => {
        expect(parsed().get("foo")).toBe("bar");
        expect(key(parsed(), "bar")).toBe("foo");
      });

      it("parses non-zero number as string", () => {
        expect(parsed().get("answer")).toBe("42");
        expect(key(parsed(), "42")).toBe("answer");
      });

      it("parses nil as empty string", () => {
        expect(parsed().get("krill")).toBe("");
        expect(key(parsed(), "")).toBe("krill");
      });

      it("parses zero as string", () => {
        expect(parsed().get("zero")).toBe("0");
        expect(key(parsed(), "0")).toBe("zero");
      });

      it("parses false as string", () => {
        expect(parsed().get("malign")).toBe("false");
        expect(key(parsed(), "false")).toBe("malign");
      });

      it("parses true as string", () => {
        expect(parsed().get("shine")).toBe("true");
        expect(key(parsed(), "true")).toBe("shine");
      });
    });

    const parse = (contentType: string, body: unknown, options = {}) =>
      new Response(double(contentType, body), options).parsed() as Mash;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which keys dispatches
    const size = (parsed: object) => keys(parsed as Params).length;

    it("parses application/vnd.collection+json body", () => {
      const parsed = parse("application/vnd.collection+json", JSON.generate({ collection: {} }));
      expect(size(parsed)).toBe(1);
    });

    it("parses application/vnd.api+json body", () => {
      const parsed = parse("application/vnd.api+json", JSON.generate({ collection: {} }));
      expect(size(parsed)).toBe(1);
    });

    it("parses application/problem+json body", () => {
      const type = "https://tools.ietf.org/html/rfc7231#section-6.5.4";
      const body = JSON.generate({ type, title: "Not Found" });
      const parsed = parse("application/problem+json", body);
      expect(size(parsed)).toBe(2);
      expect(parsed.get("type")).toBe(type);
      expect(parsed.get("title")).toBe("Not Found");
    });

    it("doesn't try to parse other content-types", () => {
      const jsonParse = vi.spyOn(JSON, "parse");
      const parseQuery = vi.spyOn(Utils, "parseQuery");

      expect(parse("text/html", HTML)).toBeNull();
      expect(jsonParse).not.toHaveBeenCalled();
      expect(parseQuery).not.toHaveBeenCalled();
    });

    it("doesn't parse bodies which have previously been parsed", () => {
      const body = { foo: "bar", answer: 42, krill: null, zero: 0, malign: false, shine: true };
      const jsonParse = vi.spyOn(JSON, "parse");
      const parseQuery = vi.spyOn(Utils, "parseQuery");

      expect(size(parse("application/json", body))).toBe(6);
      expect(jsonParse).not.toHaveBeenCalled();
      expect(parseQuery).not.toHaveBeenCalled();
    });

    it("snakecases json keys when parsing", () => {
      const body = JSON.generate({ accessToken: "bar", MiGever: "Ani" });
      const parsed = parse("application/json", body);
      expect(size(parsed)).toBe(2);
      expect(parsed.get("access_token")).toBe("bar");
      expect(parsed.get("mi_gever")).toBe("Ani");
    });

    describe("when not snaky", () => {
      it("does not snakecase json keys when parsing", () => {
        const body = JSON.generate({ accessToken: "bar", MiGever: "Ani" });
        const parsed = parse("application/json", body, { snaky: false });
        expect(size(parsed)).toBe(2);
        expect(hashAref(parsed, "accessToken")).toBe("bar");
        expect(hashAref(parsed, "MiGever")).toBe("Ani");
        expect(hashAref(parsed, "access_token")).toBeNil();
        expect(hashAref(parsed, "mi_gever")).toBeNil();
      });
    });

    it("supports registered parsers with arity == 0; passing nothing", () => {
      Response.registerParser("arity_0", [], () => "a-ok");

      expect(parse("text/html", HTML, { parse: "arity_0" })).toBe("a-ok");
    });

    it("supports registered parsers with arity == 2; passing body and response", () => {
      const response = double("text/html", HTML);
      Response.registerParser("arity_2", [], (passedBody: unknown, passedResponse: unknown) => {
        expect(passedBody).toBe(HTML);
        expect(passedResponse).toBe(response);

        return "a-ok";
      });

      expect(new Response(response, { parse: "arity_2" }).parsed()).toBe("a-ok");
    });

    it("supports registered parsers with arity > 2; passing body and response", () => {
      const response = double("text/html", HTML);
      Response.registerParser(
        "arity_3",
        [],
        (passedBody: unknown, passedResponse: unknown, ...args: unknown[]) => {
          expect(passedBody).toBe(HTML);
          expect(passedResponse).toBe(response);
          expect(args).toBeEmpty();

          return "a-ok";
        },
      );

      expect(new Response(response, { parse: "arity_3" }).parsed()).toBe("a-ok");
    });

    it("supports directly passed parsers", () => {
      expect(parse("text/html", HTML, { parse: () => "a-ok" })).toBe("a-ok");
    });

    it("supports no parsing", () => {
      expect(parse("text/html", HTML, { parse: false })).toBeNull();
    });
  });

  describe("with xml parser registration", () => {
    const body = '<?xml version="1.0" standalone="yes" ?><foo><bar>baz</bar></foo>';

    it("tries to load multi_xml.rb and use it", () => {
      expect((Response as unknown as { _parsers: Params })._parsers["xml"]).not.toBeNil();
    });

    it("is able to parse xml", () => {
      expect(new Response(double("text/xml", body)).parsed()).toEqualRuby({ foo: { bar: "baz" } });
    });

    it("is able to parse application/xml", () => {
      expect(new Response(double("application/xml", body)).parsed()).toEqualRuby({
        foo: { bar: "baz" },
      });
    });
  });

  describe("converting to json", () => {
    it("does not blow up", () => {
      const subject = new Response({ status: 200, headers: { foo: "bar" }, body: "foo" });
      expect(() => JSON.generate(subject)).not.toThrow();
    });
  });

  describe("with custom vanilla snaky_hash_klass", () => {
    class CustomHashClass extends Hash<string, unknown> {}
    const httpResponse = double("application/json", JSON.generate({ some_key: "some_value" }));

    it("uses the specified hash class when snaky is true", () => {
      const response = new Response(httpResponse, {
        parse: "automatic",
        snaky: true,
        snakyHashKlass: CustomHashClass,
      });
      const parsed = response.parsed() as Hash<string, unknown>;
      expect(parsed).toBeInstanceOf(CustomHashClass);
      expect(parsed).not.toBeInstanceOf(Response.DEFAULT_OPTIONS.snakyHashKlass);
      expect(parsed).toEqualRuby({ some_key: "some_value" });
      expect(parsed.get("some_key")).toBe("some_value");
    });

    it("uses the default hash class when snaky_hash_klass is not specified", () => {
      const response = new Response(httpResponse, { parse: "automatic", snaky: true });
      expect(response.parsed()).not.toBeInstanceOf(CustomHashClass);
      expect(response.parsed()).toBeInstanceOf(Response.DEFAULT_OPTIONS.snakyHashKlass);
    });

    it("doesn't convert to any special hash class when snaky is false", () => {
      const response = new Response(httpResponse, {
        parse: "automatic",
        snaky: false,
        snakyHashKlass: CustomHashClass,
      });
      expect(response.parsed()).toBeInstanceOf(Object);
      expect(response.parsed()).not.toBeInstanceOf(CustomHashClass);
    });
  });

  const topLevel = { "a-b_c-d_e-F_G-H": "i-j_k-l_m-n_o-P_Q-R", arr: [1, 2, 3] };
  const nested = {
    "a-b_c-d_e-F_G-H": { "i-j_k-l_m-n_o-P_Q-R": "s-t_u-v_w-X_Y-Z" },
    arr: [1, 2, 3],
  };

  const parsedBy = (parsedResponse: object, customHashClass: HashKlass, snaky = true): Mash =>
    new Response(double("application/json", JSON.generate(parsedResponse)), {
      parse: "automatic",
      snaky,
      snakyHashKlass: customHashClass,
    }).parsed() as Mash;

  const itUsesTheSpecifiedHashClass = (
    customHashClass: () => HashKlass,
    parsedResponse: object,
    expected: Record<string, unknown>,
  ): void =>
    it("uses the specified hash class when snaky is true", () => {
      const parsed = parsedBy(parsedResponse, customHashClass());
      expect(parsed).toBeInstanceOf(customHashClass());
      expect(parsed).toEqualRuby(expected);
      const [[key, value], [arrKey, arr]] = Object.entries(expected);
      expect(parsed.get(key)).toEqualRuby(value);
      expect(parsed.get(Symbol.for(key))).toEqualRuby(value);
      expect(parsed[key]).toEqualRuby(value);
      expect(parsed.get(arrKey)).toEqualRuby(arr);
      expect(parsed.get(Symbol.for(arrKey))).toEqualRuby(arr);
      expect(parsed[arrKey]).toEqualRuby(arr);
    });

  const itDoesNotConvert = (customHashClass: () => HashKlass, parsedResponse: Params): void =>
    it("doesn't convert to any special hash class when snaky is false", () => {
      const parsed = parsedBy(parsedResponse, customHashClass(), false);
      expect(parsed).toBeInstanceOf(Object);
      expect(parsed).not.toBeInstanceOf(customHashClass());
      expect(parsed).toEqualRuby(parsedResponse);
      expect(hashAref(parsed, "a-b_c-d_e-F_G-H")).toEqualRuby(parsedResponse["a-b_c-d_e-F_G-H"]);
      expect(hashAref(parsed, "arr")).toEqual([1, 2, 3]);
    });

  const itDumps = (
    customHashClass: () => HashKlass,
    parsedResponse: object,
    extensions: "dumpValueExtensions" | "dumpHashExtensions",
    name: string,
    expected: string,
  ): void =>
    it("can dump the hash", () => {
      const parsed = parsedBy(parsedResponse, customHashClass());
      expect(parsed).toBeInstanceOf(customHashClass());
      expect((parsed.constructor as HashKlass)[extensions]().isHas(name)).toBe(true);
      expect(customHashClass().dump(parsed)).toBe(expected);
    });

  const itLoads = (
    customHashClass: () => HashKlass,
    parsedResponse: object,
    extensions: "loadValueExtensions" | "loadHashExtensions",
    name: string,
    expected: Record<string, unknown>,
  ): void =>
    it("can load the dump, and run extensions on values", () => {
      const parsed = parsedBy(parsedResponse, customHashClass());
      expect(parsed).toBeInstanceOf(customHashClass());
      expect((parsed.constructor as HashKlass)[extensions]().isHas(name)).toBe(true);
      const hydrated = customHashClass().load(customHashClass().dump(parsed));
      expect(hydrated).not.toEqualRuby(parsed.toHash());
      expect(hydrated).toEqualRuby(expected);
      const [[key, value], [arrKey, arr]] = Object.entries(expected);
      expect(hydrated.get(key)).toEqualRuby(value);
      expect(hydrated.get(Symbol.for(key))).toEqualRuby(value);
      expect(hydrated[key]).toEqualRuby(value);
      expect(hydrated.get(arrKey)).toEqualRuby(arr);
      expect(hydrated.get(Symbol.for(arrKey))).toEqualRuby(arr);
      expect(hydrated[arrKey]).toEqualRuby(arr);
    });

  const buildHashClass = (): HashKlass => {
    const klass = class extends SnakyHash.StringKeyed {};
    extend(klass, SnakyHash.Serializer);
    return klass as unknown as HashKlass;
  };

  describe("with dump_value & load_value extensions", () => {
    let klass: HashKlass;
    const customHashClass = () => klass;

    beforeEach(() => {
      klass = buildHashClass();
      klass.dumpValueExtensions().add("to_fruit", () => "banana");
      klass.loadValueExtensions().add("to_stars", () => "asdf***qwer");
    });

    describe("when hash with top-level hashes", () => {
      itUsesTheSpecifiedHashClass(customHashClass, topLevel, {
        a_b_c_d_e_f_g_h: "i-j_k-l_m-n_o-P_Q-R",
        arr: [1, 2, 3],
      });
      itDumps(
        customHashClass,
        topLevel,
        "dumpValueExtensions",
        "to_fruit",
        '{"a_b_c_d_e_f_g_h":"banana","arr":["banana","banana","banana"]}',
      );
      itLoads(customHashClass, topLevel, "loadValueExtensions", "to_stars", {
        a_b_c_d_e_f_g_h: "asdf***qwer",
        arr: ["asdf***qwer", "asdf***qwer", "asdf***qwer"],
      });
      itDoesNotConvert(customHashClass, topLevel);
    });

    describe("when hash with nested hashes", () => {
      itUsesTheSpecifiedHashClass(customHashClass, nested, {
        a_b_c_d_e_f_g_h: { i_j_k_l_m_n_o_p_q_r: "s-t_u-v_w-X_Y-Z" },
        arr: [1, 2, 3],
      });
      itDumps(
        customHashClass,
        nested,
        "dumpValueExtensions",
        "to_fruit",
        '{"a_b_c_d_e_f_g_h":{"i_j_k_l_m_n_o_p_q_r":"banana"},"arr":["banana","banana","banana"]}',
      );
      itLoads(customHashClass, nested, "loadValueExtensions", "to_stars", {
        a_b_c_d_e_f_g_h: { i_j_k_l_m_n_o_p_q_r: "asdf***qwer" },
        arr: ["asdf***qwer", "asdf***qwer", "asdf***qwer"],
      });
      itDoesNotConvert(customHashClass, nested);
    });
  });

  describe("with dump_hash & load_hash extensions", () => {
    let klass: HashKlass;
    const customHashClass = () => klass;

    beforeEach(() => {
      klass = buildHashClass();
      const transformKeys = (value: unknown, block: (key: string) => string): unknown =>
        value instanceof Hash ? value.transformKeys((key: unknown) => block(key as string)) : value;
      klass
        .dumpHashExtensions()
        .add("to_cheese", (value: unknown) =>
          transformKeys(value, (key) => key.replace(key.split("_")[0], "cheese")),
        );
      klass
        .loadHashExtensions()
        .add("to_pizza", (value: unknown) =>
          transformKeys(value, (key) => key.replace(key.split("_").at(-1)!, "pizza")),
        );
    });

    describe("when hash with top-level hashes", () => {
      itUsesTheSpecifiedHashClass(customHashClass, topLevel, {
        a_b_c_d_e_f_g_h: "i-j_k-l_m-n_o-P_Q-R",
        arr: [1, 2, 3],
      });
      itDumps(
        customHashClass,
        topLevel,
        "dumpHashExtensions",
        "to_cheese",
        '{"cheese_b_c_d_e_f_g_h":"i-j_k-l_m-n_o-P_Q-R","cheese":[1,2,3]}',
      );
      itLoads(customHashClass, topLevel, "loadHashExtensions", "to_pizza", {
        cpizzaeese_b_c_d_e_f_g_h: "i-j_k-l_m-n_o-P_Q-R",
        pizza: [1, 2, 3],
      });
      itDoesNotConvert(customHashClass, topLevel);
    });

    describe("when hash with nested hashes", () => {
      itUsesTheSpecifiedHashClass(customHashClass, nested, {
        a_b_c_d_e_f_g_h: { i_j_k_l_m_n_o_p_q_r: "s-t_u-v_w-X_Y-Z" },
        arr: [1, 2, 3],
      });
      itDumps(
        customHashClass,
        nested,
        "dumpHashExtensions",
        "to_cheese",
        '{"cheese_b_c_d_e_f_g_h":{"cheese_j_k_l_m_n_o_p_q_r":"s-t_u-v_w-X_Y-Z"},"cheese":[1,2,3]}',
      );
      itLoads(customHashClass, nested, "loadHashExtensions", "to_pizza", {
        cpizzaeese_b_c_d_e_f_g_h: { cheese_j_k_l_m_n_o_p_q_pizza: "s-t_u-v_w-X_Y-Z" },
        pizza: [1, 2, 3],
      });
      itDoesNotConvert(customHashClass, nested);
    });
  });
});
