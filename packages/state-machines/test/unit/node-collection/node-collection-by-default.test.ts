import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";

describe("NodeCollectionByDefaultTest", () => {
  let machine: any;
  let collection: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    collection = new NodeCollection(machine);
  });

  it("should not have any nodes", () => {
    expect(collection.length).toEqual(0);
  });

  it("should have a machine", () => {
    expect(collection.machine).toEqualRuby(machine);
  });

  it("should index by name", () => {
    let object: any;
    collection.append((object = new Node("parked")));
    expect(collection.get("parked")).toEqualRuby(object);
  });
});
