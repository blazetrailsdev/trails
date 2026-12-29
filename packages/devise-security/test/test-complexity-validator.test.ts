import { beforeEach, describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import type * as Validates from "@blazetrails/activemodel/validations/validates";
import type { Extended } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import "./test-helper.js";

describe("PasswordComplexityValidatorTest", () => {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ModelWithPassword extends Validations {}
  class ModelWithPassword {
    declare static validates: Extended<typeof Validates>["validates"];
    declare static clearValidatorsBang: () => void;

    static {
      include(this, Validations);
    }

    constructor(readonly password: string) {}
  }

  beforeEach(() => {
    ModelWithPassword.clearValidatorsBang();
  });

  function createModel(password: string, opts: Record<string, number> = {}): ModelWithPassword {
    ModelWithPassword.validates("password", { "devise_security/password_complexity": opts });
    return new ModelWithPassword(password);
  }

  it("with no rules anything goes", async () => {
    expect(await createModel("aaaa").isValid()).toBeTruthy();
  });

  it("allows blank", async () => {
    expect(await createModel("", { upper: 1 }).isValid()).toBeTruthy();
  });

  it("enforces uppercase invalid", async () => {
    const model = createModel("aaaa", { upper: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one upper-case letter"],
    });
  });

  it("enforces uppercase valid", async () => {
    expect(await createModel("Aaaa", { upper: 1 }).isValid()).toBeTruthy();
  });

  it("enforces uppercase count invalid", async () => {
    const model = createModel("Aaaa", { upper: 2 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least 2 upper-case letters"],
    });
  });

  it("enforces uppercase count valid", async () => {
    expect(await createModel("AAaa", { upper: 2 }).isValid()).toBeTruthy();
  });

  it("enforces digit invalid", async () => {
    const model = createModel("aaaa", { digit: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one digit"],
    });
  });

  it("enforces digit valid", async () => {
    expect(await createModel("1aaa", { digit: 1 }).isValid()).toBeTruthy();
  });

  it("enforces digit count invalid", async () => {
    const model = createModel("1aaa", { digit: 2 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least 2 digits"],
    });
  });

  it("enforces digit count valid", async () => {
    expect(await createModel("11aa", { digit: 2 }).isValid()).toBeTruthy();
  });

  it("enforces digits invalid", async () => {
    const model = createModel("aaaa", { digits: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one digit"],
    });
  });

  it("enforces digits valid", async () => {
    expect(await createModel("1aaa", { digits: 1 }).isValid()).toBeTruthy();
  });

  it("enforces digits count invalid", async () => {
    const model = createModel("1aaa", { digits: 2 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least 2 digits"],
    });
  });

  it("enforces digits count valid", async () => {
    expect(await createModel("11aa", { digits: 2 }).isValid()).toBeTruthy();
  });

  it("enforces lower invalid", async () => {
    const model = createModel("AAAA", { lower: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one lower-case letter"],
    });
  });

  it("enforces lower valid", async () => {
    expect(await createModel("aAAA", { lower: 1 }).isValid()).toBeTruthy();
  });

  it("enforces lower count invalid", async () => {
    const model = createModel("aAAA", { lower: 2 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least 2 lower-case letters"],
    });
  });

  it("enforces lower count valid", async () => {
    expect(await createModel("aaAA", { lower: 2 }).isValid()).toBeTruthy();
  });

  it("enforces symbol invalid", async () => {
    const model = createModel("aaaa", { symbol: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one punctuation mark or symbol"],
    });
  });

  it("enforces symbol valid", async () => {
    expect(await createModel("!aaa", { symbol: 1 }).isValid()).toBeTruthy();
  });

  it("enforces symbol count invalid", async () => {
    const model = createModel("!aaa", { symbol: 2 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least 2 punctuation marks or symbols"],
    });
  });

  it("enforces symbol count valid", async () => {
    expect(await createModel("!!aa", { symbol: 2 }).isValid()).toBeTruthy();
  });

  it("enforces symbols invalid", async () => {
    const model = createModel("aaaa", { symbols: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one punctuation mark or symbol"],
    });
  });

  it("enforces symbols valid", async () => {
    expect(await createModel("!aaa", { symbols: 1 }).isValid()).toBeTruthy();
  });

  it("enforces symbols count invalid", async () => {
    const model = createModel("!aaa", { symbols: 2 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least 2 punctuation marks or symbols"],
    });
  });

  it("enforces symbols count valid", async () => {
    expect(await createModel("!!aa", { symbols: 2 }).isValid()).toBeTruthy();
  });

  it("enforces combination only lower invalid", async () => {
    const model = createModel("aaaa", { lower: 1, upper: 1, digit: 1, symbol: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: [
        "must contain at least one digit",
        "must contain at least one punctuation mark or symbol",
        "must contain at least one upper-case letter",
      ],
    });
  });

  it("enforces combination only upper invalid", async () => {
    const model = createModel("AAAA", { lower: 1, upper: 1, digit: 1, symbol: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: [
        "must contain at least one digit",
        "must contain at least one lower-case letter",
        "must contain at least one punctuation mark or symbol",
      ],
    });
  });

  it("enforces combination only digit invalid", async () => {
    const model = createModel("1111", { lower: 1, upper: 1, digit: 1, symbol: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: [
        "must contain at least one lower-case letter",
        "must contain at least one punctuation mark or symbol",
        "must contain at least one upper-case letter",
      ],
    });
  });

  it("enforces combination only symbol invalid", async () => {
    const model = createModel("!!!!", { lower: 1, upper: 1, digit: 1, symbol: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: [
        "must contain at least one digit",
        "must contain at least one lower-case letter",
        "must contain at least one upper-case letter",
      ],
    });
  });

  it("enforces combination some but not all invalid", async () => {
    const model = createModel("aAa!", { lower: 1, upper: 1, digit: 1, symbol: 1 });

    expect(await model.isValid()).toBeFalsy();
    expect(Object.fromEntries(model.errors.messages)).toEqual({
      [Symbol.for("password")]: ["must contain at least one digit"],
    });
  });

  it("enforces combination all valid", async () => {
    const model = createModel("aA1!", { lower: 1, upper: 1, digit: 1, symbol: 1 });

    expect(await model.isValid()).toBeTruthy();
  });
});
