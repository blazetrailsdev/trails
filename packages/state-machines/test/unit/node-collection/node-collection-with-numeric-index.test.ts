import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";

describe("NodeCollectionWithNumericIndexTest", () => {
  let collection: any;
  let parked: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine, { index: ["name", "value"] });
    parked = new Node(10, 1);
    collection.append(parked);
  });

  it("should index by name", () => {
    expect(collection.get(10)).toEqualRuby(parked);
  });

  it("should index by string name", () => {
    expect(collection.get("10")).toEqualRuby(parked);
  });

  it("should index by symbol name", () => {
    expect(collection.get("10")).toEqualRuby(parked);
  });
});
