import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Callback } from "@blazetrails/state-machines/callback";
import { assertRaises } from "../../support/assertions.js";

describe("CallbackTest", () => {
  it("should raise exception if invalid type specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new Callback("invalid", () => {});
    });
    expect(exception.message).toEqual("Type must be :before, :after, :around, or :failure");
  });

  it("should not raise exception if using before type", () => {
    new Callback("before", () => {});
  });

  it("should not raise exception if using after type", () => {
    new Callback("after", () => {});
  });

  it("should not raise exception if using around type", () => {
    new Callback("around", () => {});
  });

  it("should not raise exception if using failure type", () => {
    new Callback("failure", () => {});
  });

  it("should raise exception if no methods specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      new Callback("before");
    });
    expect(exception.message).toEqual("Method(s) for callback must be specified");
  });

  it("should not raise exception if method specified in do option", () => {
    new Callback("before", { do: "run" });
  });

  it("should not raise exception if method specified as argument", () => {
    new Callback("before", "run");
  });

  it("should not raise exception if method specified as block", () => {
    new Callback("before", "run", () => {});
  });

  it("should not raise exception if implicit option specified", () => {
    new Callback("before", { do: "run", invalid: "valid" });
  });

  it("should not bind to objects", () => {
    expect(Callback.bindToObject).toBeFalsy();
  });

  it("should not have a terminator", () => {
    expect(Callback.terminator).toBeNull();
  });
});
