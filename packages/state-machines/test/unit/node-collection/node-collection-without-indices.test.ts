import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("NodeCollectionWithoutIndicesTest", () => {
  let collection: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine, { index: [] });
  });

  it("should allow adding node", () => {
    collection.append({});
    expect(collection.length).toEqual(1);
  });

  it("should not allow keys retrieval", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      collection.keys();
    });
    expect(exception.message).toEqual("No indices configured");
  });

  it("should not allow lookup", async () => {
    collection.append({});
    const exception: any = await assertRaises(ArgumentError, () => {
      collection.get(0);
    });
    expect(exception.message).toEqual("No indices configured");
  });

  it("should not allow fetching", async () => {
    collection.append({});
    const exception: any = await assertRaises(ArgumentError, () => {
      collection.fetch(0);
    });
    expect(exception.message).toEqual("No indices configured");
  });
});
