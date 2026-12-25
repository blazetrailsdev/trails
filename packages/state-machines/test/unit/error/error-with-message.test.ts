import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("ErrorWithMessageTest", () => {
  let machine: any;
  let collection: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    collection = new NodeCollection(machine);
  });

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new NodeCollection(machine, { invalid: true });
    });
    expect(exception.message).toEqual("Unknown key: :invalid. Valid keys are: :index, :stringKeys");
  });

  it("should raise exception on lookup if invalid index specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      collection.get("something", "invalid");
    });
    expect(exception.message).toEqual("Invalid index: :invalid");
  });

  it("should raise exception on fetch if invalid index specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      collection.fetch("something", "invalid");
    });
    expect(exception.message).toEqual("Invalid index: :invalid");
  });
});
