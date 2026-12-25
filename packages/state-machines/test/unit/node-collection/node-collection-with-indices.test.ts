import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { assertRaises } from "../../support/assertions.js";

describe("NodeCollectionWithIndicesTest", () => {
  let collection: any;
  let object: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine, { index: ["name", "value"] });
    object = new Node("parked", 1);
    collection.append(object);
  });

  it("should use first index by default on key retrieval", () => {
    expect(collection.keys()).toEqual(["parked"]);
  });

  it("should allow customizing index for key retrieval", () => {
    expect(collection.keys("value")).toEqual([1]);
  });

  it("should use first index by default on lookup", () => {
    expect(collection.get("parked")).toEqualRuby(object);
    expect(collection.get(1)).toBeNull();
  });

  it("should allow customizing index on lookup", () => {
    expect(collection.get(1, "value")).toEqualRuby(object);
    expect(collection.get("parked", "value")).toBeNull();
  });

  it("should use first index by default on fetch", async () => {
    expect(collection.fetch("parked")).toEqualRuby(object);
    const exception: any = await assertRaises(IndexError, () => {
      collection.fetch(1);
    });
    expect(exception.message).toEqual("1 is an invalid name");
  });

  it("should allow customizing index on fetch", async () => {
    expect(collection.fetch(1, "value")).toEqualRuby(object);
    const exception: any = await assertRaises(IndexError, () => {
      collection.fetch("parked", "value");
    });
    expect(exception.message).toEqual(":parked is an invalid value");
  });
});
