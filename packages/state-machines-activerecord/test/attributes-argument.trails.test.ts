import { ForbiddenAttributesError } from "@blazetrails/activemodel";
import { Machine } from "@blazetrails/state-machines";
import { beforeEach, describe, expect, it } from "vitest";
import { ProtectedParams } from "../../activerecord/test/support/stubs/strong-parameters.js";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe.each([
  ["static", "parked"],
  ["dynamic", () => "parked"],
])("the attributes a record with a %s initial state is built from", (_kind, initial: any) => {
  let model: any;

  beforeEach(async () => {
    model = await newModel();
    new Machine(model, { initial }).state("parked", "idling");
  });

  it("keep a state given in a Map", () => {
    expect(new model(new Map([["state", "idling"]])).state).toEqual("idling");
    expect(new model(new Map()).state).toEqual("parked");
  });

  it("keep a state given in permitted parameters", () => {
    const params = new ProtectedParams({ state: "idling" });
    expect(new model(params.permitBang()).state).toEqual("idling");
  });

  it("raise for unpermitted parameters", () => {
    expect(() => new model(new ProtectedParams({ state: "idling" }))).toThrow(
      ForbiddenAttributesError,
    );
  });

  it("read the model's own scopeAttributes", () => {
    model.isScopeAttributes = () => true;
    model.scopeAttributes = () => ({ state: "idling" });
    expect(new model().state).toEqual("idling");
  });
});
