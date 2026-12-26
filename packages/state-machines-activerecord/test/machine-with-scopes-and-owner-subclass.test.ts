import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { createInState, newModel, newSubclass, useModels } from "./test-helper.js";

useModels();

describe("MachineWithScopesAndOwnerSubclassTest", () => {
  let model: any;
  let subclass: any;
  let subclassMachine: any;

  beforeEach(async () => {
    model = await newModel();
    new Machine(model, "state");
    subclass = newSubclass(model);
    subclassMachine = subclass.stateMachine("state", () => {});
    subclassMachine.state("parked", "idling", "first_gear");
  });

  it("should only include records with subclass states in with scope", async () => {
    const parked: any = await createInState(subclass, "parked");
    const idling: any = await createInState(subclass, "idling");
    expect(await subclass.withStates("parked", "idling").all().toA()).toEqualRuby([parked, idling]);
  });

  it("should only include records without subclass states in without scope", async () => {
    const parked: any = await createInState(subclass, "parked");
    const idling: any = await createInState(subclass, "idling");
    await createInState(subclass, "first_gear");
    expect(await subclass.withoutStates("first_gear").all().toA()).toEqualRuby([parked, idling]);
  });
});
