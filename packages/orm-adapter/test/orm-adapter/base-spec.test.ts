import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base } from "../../lib/index.js";

type Exposed = {
  extractConditionsBang(options?: Record<string, unknown>): unknown;
  isValidObject(object: unknown): boolean;
  normalizeOrder(order: unknown): unknown;
};

describe("OrmAdapter::Base", () => {
  const subject = () => new Base(Object) as unknown as Exposed;

  describe("#extract_conditions!", () => {
    const conditions = { foo: "bar" };
    const order = [["foo", "asc"]];
    const limit = 1;
    const offset = 2;

    it("(<conditions>)", () => {
      expect(subject().extractConditionsBang({ ...conditions })).toEqual([
        conditions,
        [],
        null,
        null,
      ]);
    });

    it("(:conditions => <conditions>)", () => {
      expect(subject().extractConditionsBang({ conditions })).toEqual([conditions, [], null, null]);
    });

    it("(:order => <order>)", () => {
      expect(subject().extractConditionsBang({ order })).toEqual([{}, order, null, null]);
    });

    it("(:limit => <limit>)", () => {
      expect(subject().extractConditionsBang({ limit })).toEqual([{}, [], limit, null]);
    });

    it("(:offset => <offset>)", () => {
      expect(subject().extractConditionsBang({ offset })).toEqual([{}, [], null, offset]);
    });

    it("(:conditions => <conditions>, :order => <order>)", () => {
      expect(subject().extractConditionsBang({ conditions, order })).toEqual([
        conditions,
        order,
        null,
        null,
      ]);
    });

    it("(:conditions => <conditions>, :limit => <limit>)", () => {
      expect(subject().extractConditionsBang({ conditions, limit })).toEqual([
        conditions,
        [],
        limit,
        null,
      ]);
    });

    it("(:conditions => <conditions>, :offset => <offset>)", () => {
      expect(subject().extractConditionsBang({ conditions, offset })).toEqual([
        conditions,
        [],
        null,
        offset,
      ]);
    });

    describe("#valid_object?", () => {
      it("determines whether an object is valid for the current model class", () => {
        expect(subject().isValidObject(new Object())).toBe(true);
        expect(subject().isValidObject(String())).toBe(false);
      });
    });

    describe("#normalize_order", () => {
      it("(nil) returns []", () => {
        expect(subject().normalizeOrder(null)).toEqual([]);
      });

      it(":foo returns [[:foo, :asc]]", () => {
        expect(subject().normalizeOrder("foo")).toEqual([["foo", "asc"]]);
      });

      it("[:foo] returns [[:foo, :asc]]", () => {
        expect(subject().normalizeOrder(["foo"])).toEqual([["foo", "asc"]]);
      });

      it("[:foo, :desc] returns [[:foo, :desc]]", () => {
        expect(subject().normalizeOrder(["foo", "desc"])).toEqual([["foo", "desc"]]);
      });

      it("[:foo, [:bar, :asc], [:baz, :desc], :bing] returns [[:foo, :asc], [:bar, :asc], [:baz, :desc], [:bing, :asc]]", () => {
        expect(subject().normalizeOrder(["foo", ["bar", "asc"], ["baz", "desc"], "bing"])).toEqual([
          ["foo", "asc"],
          ["bar", "asc"],
          ["baz", "desc"],
          ["bing", "asc"],
        ]);
      });

      it("[[:foo, :wtf]] raises ArgumentError", () => {
        expect(() => subject().normalizeOrder([["foo", "wtf"]])).toThrow(ArgumentError);
      });

      it("[[:foo, :asc, :desc]] raises ArgumentError", () => {
        expect(() => subject().normalizeOrder([["foo", "asc", "desc"]])).toThrow(ArgumentError);
      });
    });
  });
});
