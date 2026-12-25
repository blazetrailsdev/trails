import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";

describe("NodeCollectionWithPredefinedContextsTest", () => {
  let collection: any;
  let contextsRun: any;

  beforeEach(() => {
    let localContextsRun: any;
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine);
    contextsRun = localContextsRun = [];
    collection.context(["parked"], (_state: any) => localContextsRun.push("parked"));
    collection.context(["parked"], (_state: any) => localContextsRun.push("second_parked"));
  });

  it("should run contexts in the order defined", () => {
    collection.append(new Node("parked"));
    expect(contextsRun).toEqual(["parked", "second_parked"]);
  });

  it("should not run contexts if not matched", () => {
    collection.append(new Node("idling"));
    expect(contextsRun).toHaveLength(0);
  });
});
