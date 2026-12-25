import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";

describe("NodeCollectionWithPostdefinedContextsTest", () => {
  let collection: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine);
    collection.append(new Node("parked"));
  });

  it("should run context if matched", () => {
    const contextsRun: any = [];
    collection.context(["parked"], (_state: any) => contextsRun.push("parked"));
    expect(contextsRun).toEqual(["parked"]);
  });

  it("should not run contexts if not matched", () => {
    const contextsRun: any = [];
    collection.context(["idling"], (_state: any) => contextsRun.push("idling"));
    expect(contextsRun).toHaveLength(0);
  });
});
