import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.FeatureCheckContext;

describe("Flipper::FeatureCheckContext", () => {
  const featureName = "new_profiles";
  let values: InstanceType<typeof Flipper.GateValues>;
  let actor: InstanceType<typeof Flipper.Actor>;
  let options: ConstructorParameters<typeof describedClass>[0];

  beforeEach(() => {
    values = new Flipper.GateValues({});
    actor = new Flipper.Actor("5");
    options = {
      featureName,
      values,
      actors: [actor] as never,
    };
  });

  it("initializes just fine", () => {
    const instance = new describedClass({ ...options });
    expect(instance.featureName).toEqual(featureName);
    expect(instance.values).toEqualRuby(values);
    expect(instance.actors).toEqual([actor]);
  });

  it("requires feature_name", () => {
    Reflect.deleteProperty(options, "featureName");
    expect(() => new describedClass({ ...options })).toThrow(ArgumentError);
  });

  it("requires values", () => {
    Reflect.deleteProperty(options, "values");
    expect(() => new describedClass({ ...options })).toThrow(ArgumentError);
  });

  it("requires actors", () => {
    Reflect.deleteProperty(options, "actors");
    expect(() => new describedClass({ ...options })).toThrow(ArgumentError);
  });

  it("knows actors_value", () => {
    const args = { ...options, values: new Flipper.GateValues({ actors: new Set(["User;1"]) }) };
    expect(new describedClass({ ...args }).actorsValue).toEqual(new Set(["User;1"]));
  });

  it("knows groups_value", () => {
    const args = { ...options, values: new Flipper.GateValues({ groups: new Set(["admins"]) }) };
    expect(new describedClass({ ...args }).groupsValue).toEqual(new Set(["admins"]));
  });

  it("knows boolean_value", () => {
    const instance = new describedClass({
      ...options,
      values: new Flipper.GateValues({ boolean: true }),
    });
    expect(instance.booleanValue).toEqual(true);
  });

  it("knows percentage_of_actors_value", () => {
    const args = { ...options, values: new Flipper.GateValues({ percentage_of_actors: 14 }) };
    expect(new describedClass({ ...args }).percentageOfActorsValue).toEqual(14);
  });

  it("knows percentage_of_time_value", () => {
    const args = { ...options, values: new Flipper.GateValues({ percentage_of_time: 41 }) };
    expect(new describedClass({ ...args }).percentageOfTimeValue).toEqual(41);
  });
});
