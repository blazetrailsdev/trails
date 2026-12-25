import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Node } from "../../files/node.js";
import { AllMatcher, BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("NodeCollectionWithMatcherContextsTest", () => {
  let collection: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass());
    collection = new NodeCollection(machine);
    collection.append(new Node("parked"));
  });

  it("should always run all matcher context", () => {
    const contextsRun: any = [];
    collection.context([AllMatcher.instance()], (_state: any) => contextsRun.push("all"));
    expect(contextsRun).toEqual(["all"]);
  });

  it("should only run blacklist matcher if not matched", () => {
    const contextsRun: any = [];
    collection.context([new BlacklistMatcher(["parked"])], (_state: any) =>
      contextsRun.push("blacklist"),
    );
    expect(contextsRun).toHaveLength(0);
    collection.append(new Node("idling"));
    expect(contextsRun).toEqual(["blacklist"]);
  });
});
