import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { OptionsValidator } from "@blazetrails/state-machines/options-validator";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("OptionsValidatorExclusiveKeysTest", () => {
  it("should not raise exception if no keys found", () => {
    OptionsValidator.assertExclusiveKeysBang({ on: "park" }, "only", "except");
  });

  it("should not raise exception if one key found", () => {
    OptionsValidator.assertExclusiveKeysBang({ only: "parked" }, "only", "except");
    OptionsValidator.assertExclusiveKeysBang({ except: "parked" }, "only", "except");
  });

  it("should raise exception if two keys found", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      OptionsValidator.assertExclusiveKeysBang(
        { only: "parked", except: "parked" },
        "only",
        "except",
      );
    });
    expect(exception.message).toEqual("Conflicting keys: only, except");
  });

  it("should raise exception if multiple keys found", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      OptionsValidator.assertExclusiveKeysBang(
        { only: "parked", except: "parked", on: "park" },
        "only",
        "except",
        "with",
      );
    });
    expect(exception.message).toEqual("Conflicting keys: only, except");
  });

  it("should include caller info in error message", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      OptionsValidator.assertExclusiveKeysBang(
        { only: "parked", except: "parked" },
        "only",
        "except",
        { callerInfo: "TestClass#test_method" },
      );
    });
    expect(exception.message).toMatch(/in TestClass#test_method/);
  });
});
