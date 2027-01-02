/* eslint-disable @typescript-eslint/no-empty-object-type --
   Each model below spells `include ActiveModel::Attributes` in its class body, the way the Rails
   test model it mirrors does (attributes_test.rb:6-8); the empty class/interface merge beside it is
   how `include()` surfaces those members on the type side. */
import { describe, it, expect, vi } from "vitest";
import { Model, Errors } from "../../lib/index.js";
import {
  NumericalityValidator,
  parseAsNumber,
  prepareValueForValidation,
} from "../../lib/validations/numericality.js";
import { Attributes, type AttributesClassHalf } from "../../lib/attributes.js";
import { include } from "@blazetrails/activesupport";
import { Range } from "@blazetrails/ruby-compat/range";

class Person extends Model {
  name: string | null = null;
  age: number | null = null;
}

describe("NumericalityValidator (trails-only)", () => {
  it("hands the Range to the error and renders it through to_s", async () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];
      declare static validatesNumericalityOf: (...args: unknown[]) => void;

      static {
        include(this, Attributes);
        this.attribute("approved", "integer");
        this.validatesNumericalityOf("approved", { in: new Range(1, 3) });
      }
    }
    interface User extends Attributes {}

    const user = new User({ approved: 4 });
    expect(await user.isValid()).toBe(false);
    expect(user.errors.get("approved")).toEqual(["must be in 1..3"]);
    expect(user.errors.details.get(Symbol.for("approved"))![0].count).toBeInstanceOf(Range);
  });

  it("rejects blank and whitespace-only strings", async () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
        this.validates("name", { numericality: true });
      }
    }
    interface User extends Attributes {}

    expect(await new User({ name: "" }).isValid()).toBe(false);
    expect(await new User({ name: "   " }).isValid()).toBe(false);
  });

  it("rejects JS binary and octal literal strings", async () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
        this.validates("name", { numericality: true });
      }
    }
    interface User extends Attributes {}

    expect(await new User({ name: "0b10" }).isValid()).toBe(false);
    expect(await new User({ name: "0o10" }).isValid()).toBe(false);
    expect(await new User({ name: "  0b10" }).isValid()).toBe(false);
    expect(await new User({ name: "+0o10" }).isValid()).toBe(false);
  });

  it("rejects hexadecimal literal strings HEXADECIMAL_REGEX anchors on", async () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("name", "string");
        this.validates("name", { numericality: true });
      }
    }
    interface User extends Attributes {}

    expect(await new User({ name: "0x10" }).isValid()).toBe(false);
    expect(await new User({ name: "+0x10" }).isValid()).toBe(false);
    expect(await new User({ name: "  0x10" }).isValid()).toBe(true);
  });

  it("rejects non-string/non-number values (boolean, Temporal.Instant, plain object)", async () => {
    class User extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("flag", "boolean");
        this.attribute("when", "datetime");
        this.validates("flag", { numericality: true });
        this.validates("when", { numericality: true });
      }
    }
    interface User extends Attributes {}

    expect(await new User({ flag: true }).isValid()).toBe(false);
    expect(await new User({ flag: false }).isValid()).toBe(false);
    expect(await new User({ when: "2026-04-29T00:00:00Z" }).isValid()).toBe(false);
  });

  it("rejects plain object values via NumericalityValidator.validateEach directly", () => {
    const v = new NumericalityValidator({ attributes: ["age"] });
    const errs = new Errors(new Person());
    const stubRecord = { errors: errs };
    v.validateEach(stubRecord, "age", { not: "a number" });
    expect(errs.messagesFor("age")).toHaveLength(1);
    expect(errs.where("age", ":not_a_number")).toHaveLength(1);
  });

  it("rounds to the scale passed as a keyword argument", () => {
    const v = new NumericalityValidator({ attributes: ["age"], lessThan: 2 });
    const errs = new Errors(new Person());
    v.validateEach({ errors: errs }, "age", 1.996, { precision: 15, scale: 2 });
    expect(errs.where("age", ":less_than")).toHaveLength(1);
  });

  it("rounds a whole-valued Float to the precision", () => {
    expect(parseAsNumber("1234.0", 3, null)).toBe(1230);
    expect(parseAsNumber("1234.001", 3, 2)).toBe(1230);
    expect(parseAsNumber("1234567890123456.0", 15, 2)).toBe(1234567890123460);
    expect(parseAsNumber("1234", 3, 2)).toBe(1234);
  });

  it("validates against the raw before-type-cast value (prepareValueForValidation)", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreCameFromUser = true;
      scoreBeforeTypeCast = "abc";
      readAttribute(_name: string) {
        return 0;
      }
    }
    const rec = new MockRecord();
    expect(
      prepareValueForValidation.call(
        new NumericalityValidator({ attributes: ["score"] }),
        0,
        rec as never,
        "score",
      ),
    ).toBe("abc");
  });

  it("returns the cast value when the attribute was changed in place", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreCameFromUser = true;
      scoreBeforeTypeCast = "abc";
      attributeChangedInPlace(_name: string) {
        return true;
      }
      readAttribute(_name: string) {
        return 0;
      }
    }
    const rec = new MockRecord();
    expect(
      prepareValueForValidation.call(
        new NumericalityValidator({ attributes: ["score"] }),
        10,
        rec as never,
        "score",
      ),
    ).toBe(10);
  });

  it("dispatches the changed-in-place guard through the receiver, so a subclass override wins", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreCameFromUser = true;
      scoreBeforeTypeCast = "abc";
      attributeChangedInPlace(_name: string) {
        return true;
      }
    }
    class NeverChangedInPlaceValidator extends NumericalityValidator {
      override isRecordAttributeChangedInPlace = (): boolean => false;
    }
    const validator = new NeverChangedInPlaceValidator({ attributes: ["score"] });
    const rec = new MockRecord();
    expect(prepareValueForValidation.call(validator, 10, rec as never, "score")).toBe("abc");
  });

  it("isAllowOnlyInteger honors a record-method onlyInteger (Ruby truthiness)", async () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("score", "string");
        this.validates("score", { numericality: { onlyInteger: ":strictMode" } });
      }
      strictMode(): boolean {
        return true;
      }
    }
    interface Person extends Attributes {}

    expect(await new Person({ score: "5" }).isValid()).toBe(true);
    const f = new Person({ score: "5.5" });
    expect(await f.isValid()).toBe(false);
    expect(f.errors.messagesFor("score")).toContain("must be an integer");
  });

  it("odd/even truncates float via Math.trunc before checking parity (2.5 → 2, even)", async () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("score", "float");
        this.validates("score", { numericality: { even: true } });
      }
    }
    interface Person extends Attributes {}

    expect(await new Person({ score: 2.5 }).isValid()).toBe(true);
    expect(await new Person({ score: 3.5 }).isValid()).toBe(false);
  });

  it("odd/even truncates negative float via Math.trunc (-2.5 → -2, even)", async () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("score", "float");
        this.validates("score", { numericality: { odd: true } });
      }
    }
    interface Person extends Attributes {}

    expect(await new Person({ score: -3.5 }).isValid()).toBe(true);
    expect(await new Person({ score: -2.5 }).isValid()).toBe(false);
  });

  it("odd/even truncation: 2.9 is even (truncates to 2, not rounds to 3)", async () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("score", "float");
        this.validates("score", { numericality: { even: true } });
      }
    }
    interface Person extends Attributes {}

    expect(await new Person({ score: 2.9 }).isValid()).toBe(true);
    expect(await new Person({ score: 3.9 }).isValid()).toBe(false);
  });

  it("cameFromUser absent (AM Model) → validates the cast value", async () => {
    class Person extends Model {
      declare static attribute: AttributesClassHalf["attribute"];

      static {
        include(this, Attributes);
        this.attribute("age", "integer");
        this.validates("age", { numericality: true });
      }
    }
    interface Person extends Attributes {}

    const p = new Person({ age: "abc" });
    expect("ageCameFromUser" in (p as unknown as object)).toBe(false);
    expect((p as unknown as { age: unknown }).age).toBe(0);
    expect(await p.isValid()).toBe(true);
  });

  it("cameFromUser false → validates cast value (readAttribute)", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreCameFromUser = false;
      scoreBeforeTypeCast = "not-a-number-string";
      readAttribute(_name: string) {
        return 42;
      }
    }
    const rec = new MockRecord();
    const result = prepareValueForValidation.call(
      new NumericalityValidator({ attributes: ["score"] }),
      "initial",
      rec as never,
      "score",
    );
    expect(result).toBe(42);
  });

  it("cameFromUser absent → falls back to readAttributeBeforeTypeCast", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreBeforeTypeCast = "raw-value";
    }
    const rec = new MockRecord();
    const result = prepareValueForValidation.call(
      new NumericalityValidator({ attributes: ["score"] }),
      "fallback",
      rec as never,
      "score",
    );
    expect(result).toBe("raw-value");
  });

  it("cameFromUser false + no readAttributeBeforeTypeCast → readAttribute fallback", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreCameFromUser = false;
      readAttribute(_name: string) {
        return 99;
      }
    }
    const rec = new MockRecord();
    const result = prepareValueForValidation.call(
      new NumericalityValidator({ attributes: ["score"] }),
      "initial",
      rec as never,
      "score",
    );
    expect(result).toBe(99);
  });
  it("cameFromUser as a method is invoked, not read as a truthy function", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreBeforeTypeCast = "raw-value";
      scoreCameFromUser() {
        return true;
      }
    }
    const rec = new MockRecord();
    const result = prepareValueForValidation.call(
      new NumericalityValidator({ attributes: ["score"] }),
      "initial",
      rec as never,
      "score",
    );
    expect(result).toBe("raw-value");
  });

  it("cameFromUser as a method returning false takes the readAttribute arm", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreBeforeTypeCast = "raw-value";
      scoreCameFromUser() {
        return false;
      }
      readAttribute(_name: string) {
        return 99;
      }
    }
    const rec = new MockRecord();
    const result = prepareValueForValidation.call(
      new NumericalityValidator({ attributes: ["score"] }),
      "initial",
      rec as never,
      "score",
    );
    expect(result).toBe(99);
  });

  it("beforeTypeCast as a method is invoked", () => {
    class MockRecord {
      errors = { add: vi.fn() };
      scoreBeforeTypeCast() {
        return "raw-value";
      }
    }
    const rec = new MockRecord();
    const result = prepareValueForValidation.call(
      new NumericalityValidator({ attributes: ["score"] }),
      "fallback",
      rec as never,
      "score",
    );
    expect(result).toBe("raw-value");
  });
});
