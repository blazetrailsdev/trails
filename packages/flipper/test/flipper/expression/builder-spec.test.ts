import { describe, expect, it } from "vitest";
import type { Expression } from "../../../lib/expression.js";
import { Flipper } from "../../../lib/flipper.js";

describe("Flipper::Expression::Builder", () => {
  function build(object: unknown): Expression {
    return Flipper.Expression.build(object) as Expression;
  }

  describe("#add", () => {
    it("converts to Any and adds new expressions", () => {
      const expression = build("something");
      const first = Flipper.boolean(true).eq(true);
      const second = Flipper.boolean(false).eq(false);
      const newExpression = expression.add(first, second);
      expect(newExpression).toEqualRuby(build({ Any: ["something", first, second] }));
    });
  });

  describe("#remove", () => {
    it("converts to Any and removes any expressions that match", () => {
      const expression = build("something");
      const first = Flipper.boolean(true).eq(true);
      const second = Flipper.boolean(false).eq(false);
      const newExpression = expression.remove(build("something"), first, second);
      expect(newExpression).toEqualRuby(build({ Any: [] }));
    });
  });

  it("can convert to Any", () => {
    const expression = build("something");
    const converted = expression.any();
    expect(converted).toBeInstanceOf(Flipper.Expression);
    expect(converted.function).toBe(Flipper.Expressions.Any);
    expect(converted.args).toEqualRuby([expression]);
  });

  it("can convert to All", () => {
    const expression = build("something");
    const converted = expression.all();
    expect(converted).toEqualRuby(build({ All: ["something"] }));
  });

  describe("Any", () => {
    describe("#any", () => {
      it("returns self", () => {
        const expression = build({ Any: [Flipper.boolean(true), Flipper.string("yep").eq("yep")] });
        expect(expression.any()).toBe(expression);
      });
    });

    describe("#add", () => {
      it("returns new instance with expression added", () => {
        const expression = Flipper.boolean(true);
        const other = Flipper.string("yep").eq("yep");

        const result = expression.add(other);
        expect(result.args).toEqualRuby([Flipper.boolean(true), Flipper.string("yep").eq("yep")]);
      });

      it("returns new instance with many expressions added", () => {
        const expression = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);

        const result = expression.add(second, third);
        expect(result.args).toEqualRuby([
          Flipper.boolean(true),
          Flipper.string("yep").eq("yep"),
          Flipper.number(1).lte(20),
        ]);
      });

      it("returns new instance with array of expressions added", () => {
        const expression = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);

        const result = expression.add([second, third]);
        expect(result.args).toEqualRuby([
          Flipper.boolean(true),
          Flipper.string("yep").eq("yep"),
          Flipper.number(1).lte(20),
        ]);
      });
    });

    describe("#remove", () => {
      it("returns new instance with expression removed", () => {
        const first = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);
        const expression = Flipper.any([first, second, third]);

        const result = expression.remove(second);
        expect(expression.args).toEqualRuby([first, second, third]);
        expect(result.args).toEqualRuby([first, third]);
      });

      it("returns new instance with many expressions removed", () => {
        const first = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);
        const expression = Flipper.any([first, second, third]);

        const result = expression.remove(second, third);
        expect(expression.args).toEqualRuby([first, second, third]);
        expect(result.args).toEqualRuby([first]);
      });

      it("returns new instance with array of expressions removed", () => {
        const first = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);
        const expression = Flipper.any([first, second, third]);

        const result = expression.remove([second, third]);
        expect(expression.args).toEqualRuby([first, second, third]);
        expect(result.args).toEqualRuby([first]);
      });

      it("removes equal copies when given more than 16 expressions", () => {
        const expression = Flipper.any(
          Array.from({ length: 20 }, (_, i) => i + 1).map((i) => Flipper.property("n").eq(i)),
        );
        const copies = Array.from({ length: 17 }, (_, i) => i + 1).map((i) =>
          Flipper.property("n").eq(i),
        );

        const result = expression.remove(copies);
        expect(result.args).toEqualRuby(
          Array.from({ length: 3 }, (_, i) => i + 18).map((i) => Flipper.property("n").eq(i)),
        );
      });
    });
  });

  const SHORTCUTS = {
    eq: "eq",
    neq: "neq",
    gt: "gt",
    gte: "gte",
    greater_than_or_equal: "greaterThanOrEqual",
    lt: "lt",
    lte: "lte",
    less_than_or_equal: "lessThanOrEqual",
  } as const;

  for (const [left, right, methodName, shortcutName, functionName] of [
    [2, 3, "equal", "eq", "Equal"],
    [2, 3, "notEqual", "neq", "NotEqual"],
    [2, 3, "greaterThan", "gt", "GreaterThan"],
    [2, 3, "greaterThanOrEqualTo", "gte", "GreaterThanOrEqualTo"],
    [2, 3, "greaterThanOrEqualTo", "greater_than_or_equal", "GreaterThanOrEqualTo"],
    [2, 3, "lessThan", "lt", "LessThan"],
    [2, 3, "lessThanOrEqualTo", "lte", "LessThanOrEqualTo"],
    [2, 3, "lessThanOrEqualTo", "less_than_or_equal", "LessThanOrEqualTo"],
  ] as const) {
    it(`can convert to ${functionName}`, () => {
      const expression = build(left);
      const other = build(right);
      const converted = expression[methodName](other);
      expect(converted).toEqualRuby(build({ [functionName]: [left, right] }));
    });

    it(`can convert to ${functionName} using ${shortcutName}`, () => {
      const expression = build(left);
      const other = build(right);
      const converted = expression[SHORTCUTS[shortcutName]](other);
      expect(converted).toEqualRuby(build({ [functionName]: [left, right] }));
    });

    it(`builds args into expressions when converting to ${functionName}`, () => {
      const expression = build(left);
      const other = Flipper.property("age");
      const converted = expression[methodName](other.value);
      expect(converted).toEqualRuby(build({ [functionName]: [left, other.value] }));
    });
  }

  it("can convert to PercentageOfActors", () => {
    const expression = Flipper.constant("User;1").percentageOfActors(40);
    expect(expression).toEqualRuby(build({ PercentageOfActors: ["User;1", 40] }));
  });

  describe("All", () => {
    describe("#all", () => {
      it("returns self", () => {
        const expression = Flipper.all([Flipper.boolean(true), Flipper.string("yep").eq("yep")]);
        expect(expression.all()).toBe(expression);
      });
    });

    describe("#add", () => {
      it("returns new instance with expression added", () => {
        const expression = Flipper.all([Flipper.boolean(true)]);
        const other = Flipper.string("yep").eq("yep");

        const result = expression.add(other);
        expect(result.args).toEqualRuby([Flipper.boolean(true), Flipper.string("yep").eq("yep")]);
      });

      it("returns new instance with many expressions added", () => {
        const expression = Flipper.all([Flipper.boolean(true)]);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);

        const result = expression.add(second, third);
        expect(result.args).toEqualRuby([
          Flipper.boolean(true),
          Flipper.string("yep").eq("yep"),
          Flipper.number(1).lte(20),
        ]);
      });

      it("returns new instance with array of expressions added", () => {
        const expression = Flipper.all([Flipper.boolean(true)]);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);

        const result = expression.add([second, third]);
        expect(result.args).toEqualRuby([
          Flipper.boolean(true),
          Flipper.string("yep").eq("yep"),
          Flipper.number(1).lte(20),
        ]);
      });
    });

    describe("#remove", () => {
      it("returns new instance with expression removed", () => {
        const first = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);
        const expression = Flipper.all([first, second, third]);

        const result = expression.remove(second);
        expect(expression.args).toEqualRuby([first, second, third]);
        expect(result.args).toEqualRuby([first, third]);
      });

      it("returns new instance with many expressions removed", () => {
        const first = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);
        const expression = Flipper.all([first, second, third]);

        const result = expression.remove(second, third);
        expect(expression.args).toEqualRuby([first, second, third]);
        expect(result.args).toEqualRuby([first]);
      });

      it("returns new instance with array of expressions removed", () => {
        const first = Flipper.boolean(true);
        const second = Flipper.string("yep").eq("yep");
        const third = Flipper.number(1).lte(20);
        const expression = Flipper.all([first, second, third]);

        const result = expression.remove([second, third]);
        expect(expression.args).toEqualRuby([first, second, third]);
        expect(result.args).toEqualRuby([first]);
      });
    });
  });
});
