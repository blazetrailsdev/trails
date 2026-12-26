import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithScopesTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "name", "string");
    });
    machine = new Machine(model);
    machine.state("parked", "first_gear");
    machine.state("idling", {
      value: () => {
        return "idling";
      },
    });
  });

  it("should allow chaining scopes with queries", async () => {
    const named: any = await createInState(model, "parked", { name: "a_name" });
    await createInState(model, "parked");
    expect(await model.where({ name: "a_name" }).withState("parked").toA()).toEqualRuby([named]);
  });

  it("should create singular with scope", () => {
    expect(rbObjRespondTo(model, "withState")).toBeTruthy();
  });

  it("should only include records with state in singular with scope", async () => {
    const parked: any = await createInState(model, "parked");
    await createInState(model, "idling");
    expect(await model.withState("parked").all().toA()).toEqualRuby([parked]);
  });

  it("should allow transparent with state in singular with scope", async () => {
    await createInState(model, "parked");
    await createInState(model, "idling");
    expect(await model.withState(null).all().toA()).toEqualRuby(await model.all().toA());
  });

  it("should create plural with scope", () => {
    expect(rbObjRespondTo(model, "withStates")).toBeTruthy();
  });

  it("should only include records with states in plural with scope", async () => {
    const parked: any = await createInState(model, "parked");
    const idling: any = await createInState(model, "idling");
    expect(await model.withStates("parked", "idling").all().toA()).toEqualRuby([parked, idling]);
  });

  it("should allow transparent with states in plural with scope", async () => {
    await createInState(model, "parked");
    await createInState(model, "idling");
    expect(await model.withStates(null).all().toA()).toEqualRuby(await model.all().toA());
  });

  it("should allow lookup by string name", async () => {
    const parked: any = await createInState(model, "parked");
    const idling: any = await createInState(model, "idling");
    expect(await model.withStates("parked", "idling").all().toA()).toEqualRuby([parked, idling]);
  });

  it("should create singular without scope", () => {
    expect(rbObjRespondTo(model, "withoutState")).toBeTruthy();
  });

  it("should only include records without state in singular without scope", async () => {
    const parked: any = await createInState(model, "parked");
    await createInState(model, "idling");
    expect(await model.withoutState("idling").all().toA()).toEqualRuby([parked]);
  });

  it("allow transparent without state in singular without scope", async () => {
    await createInState(model, "parked");
    await createInState(model, "idling");
    expect(await model.withoutState(null).all().toA()).toEqualRuby(await model.all().toA());
  });

  it("should create plural without scope", () => {
    expect(rbObjRespondTo(model, "withoutStates")).toBeTruthy();
  });

  it("should only include records without states in plural without scope", async () => {
    const parked: any = await createInState(model, "parked");
    const idling: any = await createInState(model, "idling");
    await createInState(model, "first_gear");
    expect(await model.withoutStates("first_gear").all().toA()).toEqualRuby([parked, idling]);
  });

  it("allow transparent without states in plural without scope", async () => {
    await createInState(model, "parked");
    await createInState(model, "idling");
    await createInState(model, "first_gear");
    expect(await model.withoutStates(null).all().toA()).toEqualRuby(await model.all().toA());
  });

  it("should allow chaining scopes", async () => {
    await createInState(model, "parked");
    const idling: any = await createInState(model, "idling");
    expect(await model.withoutState("parked").withState("idling").all().toA()).toEqualRuby([
      idling,
    ]);
  });

  it("should allow chaining transparent scopes", async () => {
    await createInState(model, "parked");
    const idling: any = await createInState(model, "idling");
    expect(await model.withState(null).withState("idling").all().toA()).toEqualRuby([idling]);
  });
});
