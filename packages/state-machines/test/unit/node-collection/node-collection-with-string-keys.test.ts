import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("NodeCollectionWithStringKeysTest", () => {
  let machine: any;
  let collection: any;
  let parked: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    collection = new NodeCollection(machine, { index: ["name", "value"], stringKeys: "name" });
    parked = new Node("parked", 1);
    collection.append(parked);
  });

  it("should find a string keyed index by string", () => {
    expect(collection.get("parked")).toBe(parked);
  });

  it("should find an exact index by its key", () => {
    expect(collection.get(1, "value")).toBe(parked);
  });

  it("should not find an exact index by string", () => {
    expect(collection.get("1", "value")).toBeNull();
    expect(collection.get("1", "value")).toBeNull();
  });

  it("should keep it exact after update", () => {
    parked.value = 2;
    collection.update(parked);
    expect(collection.get(2, "value")).toBe(parked);
    expect(collection.get("2", "value")).toBeNull();
  });

  it("should keep it exact after being copied", () => {
    const copy: any = rbObjDup(collection);
    expect(copy.get(1, "value").value).toEqual(1);
    expect(copy.get("1", "value")).toBeNull();
  });

  it("should default to every index", () => {
    const collection: any = new NodeCollection(machine, { index: ["name", "value"] });
    collection.append(new Node("parked", 1));
    expect(collection.get("1", "value").value).toEqual(1);
  });

  it("should raise for a string key index that is not an index", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      new NodeCollection(machine, { index: "name", stringKeys: "value" });
    });
    expect(error.message).toEqual("Invalid stringKeys: [:value] not in the indices");
  });
});
