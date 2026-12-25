import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";

describe("NodeCollectionAfterUpdateTest", () => {
  let collection: any;
  let parked: any;
  let idling: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine, { index: ["name", "value"] });
    parked = new Node("parked", 1);
    idling = new Node("idling", 2);
    collection.append(parked).append(idling);
    parked.name = "parking";
    parked.value = 0;
    collection.update(parked);
  });

  it("should not change the index", () => {
    expect(collection.at(0)).toEqualRuby(parked);
  });

  it("should not duplicate in the collection", () => {
    expect(collection.length).toEqual(2);
  });

  it("should add each indexed key", () => {
    expect(collection.get("parking")).toEqualRuby(parked);
    expect(collection.get(0, "value")).toEqualRuby(parked);
  });

  it("should remove each old indexed key", () => {
    expect(collection.get("parked")).toBeNull();
    expect(collection.get(1, "value")).toBeNull();
  });
});
