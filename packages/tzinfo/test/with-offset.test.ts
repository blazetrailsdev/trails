import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { TimezoneOffset, WithOffset } from "../lib/index.js";
import { assertRaises } from "./support/test-utils.js";

class TestBaseClass {
  format: string | null = null;
  strftimeResult: string | null = null;

  strftime(format: string): string {
    this.format = format;
    return this.strftimeResult!;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include TZInfo::WithOffset`. */
interface TestClass extends Omit<WithOffset, "strftime"> {}

class TestClass extends TestBaseClass {
  timezoneOffset: TimezoneOffset | null = null;

  ifTimezoneOffsetTest<T>(value: T, block: (p: TimezoneOffset, v: T) => unknown): unknown {
    return this.ifTimezoneOffset(value, (p, v) => block(p, v));
  }
}

include(TestClass, WithOffset);

function strftimeTest(
  expectedSuperFormat: string,
  format: string,
  abbreviation: string | null,
): void {
  const t = new TestClass();
  t.timezoneOffset = abbreviation ? new TimezoneOffset(0, 0, abbreviation) : null;
  const expectedResult = "super_result";
  t.strftimeResult = expectedResult;
  expect(t.strftime(format)).toBe(expectedResult);
  expect(t.format).toBe(expectedSuperFormat);
}

describe("TCWithOffset", () => {
  it("strftime", () => {
    strftimeTest("%H:%M:%S BST", "%H:%M:%S %Z", "BST");
    strftimeTest("BST", "%Z", "BST");
    strftimeTest("%%ZBST", "%%Z%Z", "BST");
    strftimeTest("BST BST", "%Z %Z", "BST");
    strftimeTest("BST %%Z %%BST %%%%Z %%%%BST", "%Z %%Z %%%Z %%%%Z %%%%%Z", "BST");
  });

  it("strftime handles percent in abbreviation", () => {
    strftimeTest("%%H:%%M:%%S", "%Z", "%H:%M:%S");
  });

  it("strftime nil timezone offset", () => {
    strftimeTest("%Z", "%Z", null);
  });

  it("strftime nil format", () => {
    const t = new TestClass();
    t.timezoneOffset = new TimezoneOffset(0, 0, "BST");
    const error = assertRaises(ArgumentError, () => t.strftime(null as unknown as string));
    expect(error.message).toMatch(/\bformat\b/);
  });

  it("if timezone offset", () => {
    const o = new TimezoneOffset(0, 0, "BST");
    const t = new TestClass();
    t.timezoneOffset = o;
    const v = new Object();
    const r = new Object();

    let blockCalled = 0;

    const result = t.ifTimezoneOffsetTest(v, (bo, bv) => {
      blockCalled += 1;
      expect(bo).toBe(o);
      expect(bv).toBe(v);
      return r;
    });

    expect(result).toBe(r);
    expect(blockCalled).toBe(1);
  });

  it("if timezone offset nil timezone offset", () => {
    const t = new TestClass();
    const v = new Object();

    const result = t.ifTimezoneOffsetTest(v, () => {
      throw new Error("block called unexpectedly");
    });
    expect(v).toBe(result);
  });
});
