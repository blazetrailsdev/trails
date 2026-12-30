import { uniq } from "@blazetrails/ruby-compat/array";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { describe, expect, it } from "vitest";
import type { Expression } from "../../lib/expression.js";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.Expression as {
  build(object: object): Expression;
} & typeof Flipper.Expression;

describe("Flipper::Expression", () => {
  describe("#build", () => {
    it("raises UnknownFunction, a NameError, for an expression it does not know", async () => {
      let error: unknown;
      expect(() => {
        try {
          describedClass.build({ Unreleased: [1] });
        } catch (e) {
          error = e;
          throw e;
        }
      }).toThrow(
        new Flipper.Expression.UnknownFunction(
          "uninitialized constant Flipper::Expressions::Unreleased",
          "Unreleased",
        ),
      );
      expect(error).toBeInstanceOf(NameError);
    });

    for (const name of ["Integer", "Object", "Kernel", "Flipper::Expressions::Equal"]) {
      it(`raises UnknownFunction for ${name}, which is not defined on Flipper::Expressions`, async () => {
        let error: unknown;
        expect(() => {
          try {
            describedClass.build({ [name]: [1] });
          } catch (e) {
            error = e;
            throw e;
          }
        }).toThrow(Flipper.Expression.UnknownFunction);
        expect((error as NameError).constantName).toEqual(name);
      });
    }

    it("can build Equal", () => {
      const expression = describedClass.build({ Equal: ["basic", "basic"] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.Equal);
      expect(expression.args).toEqualRuby([Flipper.constant("basic"), Flipper.constant("basic")]);
    });

    it("can build GreaterThanOrEqualTo", () => {
      const expression = describedClass.build({ GreaterThanOrEqualTo: [2, 1] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.GreaterThanOrEqualTo);
      expect(expression.args).toEqualRuby([Flipper.constant(2), Flipper.constant(1)]);
    });

    it("can build GreaterThan", () => {
      const expression = describedClass.build({ GreaterThan: [2, 1] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.GreaterThan);
      expect(expression.args).toEqualRuby([Flipper.constant(2), Flipper.constant(1)]);
    });

    it("can build LessThanOrEqualTo", () => {
      const expression = describedClass.build({ LessThanOrEqualTo: [2, 1] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.LessThanOrEqualTo);
      expect(expression.args).toEqualRuby([Flipper.constant(2), Flipper.constant(1)]);
    });

    it("can build LessThan", () => {
      const expression = describedClass.build({ LessThan: [2, 1] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.LessThan);
      expect(expression.args).toEqualRuby([Flipper.constant(2), Flipper.constant(1)]);
    });

    it("can build NotEqual", () => {
      const expression = describedClass.build({ NotEqual: ["basic", "plus"] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.NotEqual);
      expect(expression.args).toEqualRuby([Flipper.constant("basic"), Flipper.constant("plus")]);
    });

    it("can build Number", () => {
      const expression = describedClass.build(1);

      expect(expression).toBeInstanceOf(Flipper.Expression.Constant);
      expect(expression.value).toEqual(1);
    });

    it("can build Percentage", () => {
      const expression = describedClass.build({ Percentage: [1] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.Percentage);
      expect(expression.args).toEqualRuby([Flipper.constant(1)]);
    });

    it("can build PercentageOfActors", () => {
      const expression = describedClass.build({ PercentageOfActors: ["User;1", 40] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.PercentageOfActors);
      expect(expression.args).toEqualRuby([Flipper.constant("User;1"), Flipper.constant(40)]);
    });

    it("can build String", () => {
      const expression = describedClass.build("basic");

      expect(expression).toBeInstanceOf(Flipper.Expression.Constant);
      expect(expression.value).toEqual("basic");
    });

    it("can build Property", () => {
      const expression = describedClass.build({ Property: ["flipper_id"] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.Property);
      expect(expression.args).toEqualRuby([Flipper.constant("flipper_id")]);
    });

    it("can build SemVer", () => {
      const expression = describedClass.build({ SemVer: ["2.3.1"] });

      expect(expression).toBeInstanceOf(Flipper.Expression);
      expect(expression.function).toBe(Flipper.Expressions.SemVer);
      expect(expression.args).toEqualRuby([Flipper.constant("2.3.1")]);
    });

    it("can build a single function argument without an array", () => {
      const expression = describedClass.build({ Number: { Property: "age" } });

      expect(expression).toEqualRuby(describedClass.build({ Number: [{ Property: ["age"] }] }));
      expect(expression.value).toEqual({ Number: [{ Property: ["age"] }] });
    });
  });

  describe("#eql?", () => {
    it("returns true for same class and args", () => {
      const expression = describedClass.build("foo");
      const other = describedClass.build("foo");
      expect(expression.eql(other)).toBe(true);
    });

    it("returns false for different class", () => {
      const expression = describedClass.build("foo");
      const other = new Object();
      expect(expression.eql(other)).toBe(false);
    });

    it("returns false for different args", () => {
      const expression = describedClass.build("foo");
      const other = describedClass.build("bar");
      expect(expression.eql(other)).toBe(false);
    });
  });

  describe("#==", () => {
    it("returns true for same class and args", () => {
      const expression = describedClass.build("foo");
      const other = describedClass.build("foo");
      expect(rbEqual(expression, other)).toBe(true);
    });

    it("returns false for different class", () => {
      const expression = describedClass.build("foo");
      const other = new Object();
      expect(rbEqual(expression, other)).toBe(false);
    });

    it("returns false for different args", () => {
      const expression = describedClass.build("foo");
      const other = describedClass.build("bar");
      expect(rbEqual(expression, other)).toBe(false);
    });
  });

  describe("#hash", () => {
    it("matches for equal expressions and constants", () => {
      expect(Flipper.property("plan").eq("basic").hash()).toEqualRuby(
        Flipper.property("plan").eq("basic").hash(),
      );
      expect(describedClass.build("foo").hash()).toEqualRuby(describedClass.build("foo").hash());
    });

    it("matches for equal integer and float constants", () => {
      expect(describedClass.build(1).hash()).toEqualRuby(describedClass.build(1.0).hash());
    });

    it("lets uniq collapse equal expressions", () => {
      const expressions = [
        Flipper.property("plan").eq("basic"),
        Flipper.property("plan").eq("basic"),
        describedClass.build("foo"),
        describedClass.build("foo"),
      ];
      expect(uniq(expressions).length).toEqual(2);
    });
  });

  describe("#empty_groups?", () => {
    it("returns true for an empty group", () => {
      expect(describedClass.build({ Any: [] }).isEmptyGroups()).toBe(true);
      expect(describedClass.build({ All: [] }).isEmptyGroups()).toBe(true);
    });

    it("returns true for a nested empty group", () => {
      const expression = describedClass.build({
        Any: [{ Equal: [{ Property: ["plan"] }, "basic"] }, { All: [] }],
      });
      expect(expression.isEmptyGroups()).toBe(true);
    });

    it("returns false for groups with conditions", () => {
      const expression = describedClass.build({
        Any: [{ All: [{ Equal: [{ Property: ["plan"] }, "basic"] }] }],
      });
      expect(expression.isEmptyGroups()).toBe(false);
    });

    it("returns false for a condition", () => {
      const expression = describedClass.build({ Equal: [{ Property: ["plan"] }, "basic"] });
      expect(expression.isEmptyGroups()).toBe(false);
    });
  });

  describe("#prune_empty_groups", () => {
    const condition = { Equal: [{ Property: ["plan"] }, "basic"] };

    it("returns nil when no conditions remain", () => {
      expect(describedClass.build({ Any: [] }).pruneEmptyGroups()).toBeNull();
      expect(describedClass.build({ All: [] }).pruneEmptyGroups()).toBeNull();
      expect(describedClass.build({ Any: [{ All: [] }] }).pruneEmptyGroups()).toBeNull();
    });

    it("removes an empty All from an All parent", () => {
      const expression = describedClass.build({ All: [condition, { All: [] }] });
      expect(expression.pruneEmptyGroups()).toEqualRuby(describedClass.build({ All: [condition] }));
    });

    it("removes an empty Any from an Any parent", () => {
      const expression = describedClass.build({ Any: [condition, { Any: [] }] });
      expect(expression.pruneEmptyGroups()).toEqualRuby(describedClass.build({ Any: [condition] }));
    });

    it("keeps an empty Any inside an All because removal would broaden", () => {
      const expression = describedClass.build({ All: [condition, { Any: [] }] });
      expect(expression.pruneEmptyGroups()).toEqualRuby(expression);
    });

    it("removes an empty All from an Any parent", () => {
      const expression = describedClass.build({ Any: [condition, { All: [] }] });
      expect(expression.pruneEmptyGroups()).toEqualRuby(describedClass.build({ Any: [condition] }));
    });

    it("prunes removable groups even when a sibling cannot be removed", () => {
      const expression = describedClass.build({
        All: [{ All: [condition, { All: [] }] }, { Any: [] }],
      });
      const expected = describedClass.build({ All: [{ All: [condition] }, { Any: [] }] });
      expect(expression.pruneEmptyGroups()).toEqualRuby(expected);
    });

    it("prunes a removable group nested inside a constant-false group", () => {
      const expression = describedClass.build({
        All: [condition, { All: [{ Any: [] }, { All: [] }] }],
      });
      const expected = describedClass.build({ All: [condition, { All: [{ Any: [] }] }] });
      expect(expression.pruneEmptyGroups()).toEqualRuby(expected);
    });

    it("returns a condition untouched", () => {
      const expression = describedClass.build(condition);
      expect(expression.pruneEmptyGroups()).toEqualRuby(expression);
    });
  });

  describe("#always_true?", () => {
    it("returns true for an empty All", () => {
      expect(describedClass.build({ All: [] }).isAlwaysTrue()).toBe(true);
    });

    it("returns true for an empty All inside an Any", () => {
      const expression = describedClass.build({
        Any: [{ Equal: [{ Property: ["plan"] }, "basic"] }, { All: [] }],
      });
      expect(expression.isAlwaysTrue()).toBe(true);
    });

    it("returns false for an empty Any", () => {
      expect(describedClass.build({ Any: [] }).isAlwaysTrue()).toBe(false);
    });

    it("returns false for conditional expressions", () => {
      const expression = describedClass.build({ Equal: [{ Property: ["plan"] }, "basic"] });
      expect(expression.isAlwaysTrue()).toBe(false);
    });
  });
});
