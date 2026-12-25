import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { OptionsValidator } from "@blazetrails/state-machines/options-validator";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("OptionsValidatorTest", () => {
  it("should not raise exception if key is valid", () => {
    OptionsValidator.assertValidKeysBang({ name: "foo", value: "bar" }, "name", "value", "force");
  });

  it("should raise exception if key is invalid", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      OptionsValidator.assertValidKeysBang(
        { name: "foo", value: "bar", invalid: true },
        "name",
        "value",
        "force",
      );
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :name, :value, :force",
    );
  });

  it("should include caller info in error message", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      OptionsValidator.assertValidKeysBang({ invalid: true }, "valid", {
        callerInfo: "TestClass#test_method",
      });
    });
    expect(exception.message).toMatch(/in TestClass#test_method/);
  });
});
