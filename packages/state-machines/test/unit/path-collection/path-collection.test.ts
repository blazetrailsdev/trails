import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { PathCollection } from "@blazetrails/state-machines/path-collection";
import { assertRaises } from "../../support/assertions.js";
import { IndexError } from "@blazetrails/ruby-compat/index-error";

describe("PathCollectionTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
  });

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, async () => {
      // @ts-expect-error invalid on purpose
      await PathCollection.new(object, machine, { invalid: true });
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :from, :to, :deep, :guard",
    );
  });

  it("should raise exception if invalid from state specified", async () => {
    const exception: any = await assertRaises(IndexError, async () => {
      await PathCollection.new(object, machine, { from: "invalid" });
    });
    expect(exception.message).toEqual(":invalid is an invalid name");
  });

  it("should raise exception if invalid to state specified", async () => {
    const exception: any = await assertRaises(IndexError, async () => {
      await PathCollection.new(object, machine, { to: "invalid" });
    });
    expect(exception.message).toEqual(":invalid is an invalid name");
  });
});
