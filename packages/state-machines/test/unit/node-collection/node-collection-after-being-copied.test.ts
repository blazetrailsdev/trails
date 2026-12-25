import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

describe("NodeCollectionAfterBeingCopiedTest", () => {
  let collection: any;
  let parked: any;
  let contextsRun: any;
  let copiedCollection: any;
  let idling: any;

  beforeEach(() => {
    let localContextsRun: any;
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine);
    collection.append((parked = new Node("parked")));
    contextsRun = localContextsRun = [];
    collection.context(["parked"], (_state: any) => localContextsRun.push("parked"));
    contextsRun.length = 0;
    copiedCollection = rbObjDup(collection);
    copiedCollection.append((idling = new Node("idling")));
    copiedCollection.context(["first_gear"], (_state: any) => localContextsRun.push("first_gear"));
  });

  it("should not modify the original list", () => {
    expect(collection.length).toEqual(1);
    expect(copiedCollection.length).toEqual(2);
  });

  it("should not modify the indices", () => {
    expect(collection.get("idling")).toBeNull();
    expect(copiedCollection.get("idling")).toEqualRuby(idling);
  });

  it("should copy each node", () => {
    expect(copiedCollection.get("parked")).not.toBe(parked);
  });

  it("should not run contexts", () => {
    expect(contextsRun).toHaveLength(0);
  });

  it("should not modify contexts", () => {
    collection.append(new Node("first_gear"));
    expect(contextsRun).toHaveLength(0);
  });

  it("should copy contexts", () => {
    copiedCollection.append(new Node("parked"));
    expect(contextsRun).not.toHaveLength(0);
  });
});
