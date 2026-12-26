import { ForbiddenAttributesError } from "@blazetrails/activemodel";
import { Machine } from "@blazetrails/state-machines";
import { beforeEach, describe, expect, it } from "vitest";
import { newModel } from "./test-helper.js";

class ProtectedParams {
  private permitted = false;

  constructor(private readonly parameters: Record<string, unknown>) {}

  isPermitted(): boolean {
    return this.permitted;
  }

  permitBang(): this {
    this.permitted = true;
    return this;
  }

  toH(): Record<string, unknown> {
    return this.parameters;
  }
}

describe("the attributes a model with a machine is built from", () => {
  let model: any;

  beforeEach(() => {
    model = newModel();
    new Machine(model, { initial: "parked", integration: "active-model" });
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
});
