import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Path } from "@blazetrails/state-machines/path";
import { assertRaises } from "../../support/assertions.js";

describe("PathTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
  });

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new Path(object, machine, { invalid: true });
    });
    expect(exception.message).toEqual("Unknown key: :invalid. Valid keys are: :target, :guard");
  });
});
