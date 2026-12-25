import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";

describe("NodeCollectionWithNodesTest", () => {
  let machine: any;
  let collection: any;
  let parked: any;
  let idling: any;
  let firstGear: any;
  let secondGear: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    collection = new NodeCollection(machine);
    parked = new Node("parked", null, machine);
    idling = new Node("idling", null, machine);
    collection.append(parked);
    collection.append(idling);
  });

  it("should be able to enumerate", () => {
    const order: any = [];
    for (const object of collection) {
      order.push(object);
    }
    expect(order).toEqualRuby([parked, idling]);
  });

  it("should be able to concatenate multiple nodes", () => {
    firstGear = new Node("first_gear", null, machine);
    secondGear = new Node("second_gear", null, machine);
    collection.concat([firstGear, secondGear]);
    const order: any = [];
    for (const object of collection) {
      order.push(object);
    }
    expect(order).toEqualRuby([parked, idling, firstGear, secondGear]);
  });

  it("should be able to access by index", () => {
    expect(collection.at(0)).toEqualRuby(parked);
    expect(collection.at(1)).toEqualRuby(idling);
  });

  it("should deep copy machine changes", () => {
    const newMachine: any = new Machine(newClass());
    collection.machine = newMachine;
    expect(collection.machine).toEqualRuby(newMachine);
    expect(parked.machine).toEqualRuby(newMachine);
    expect(idling.machine).toEqualRuby(newMachine);
  });
});
