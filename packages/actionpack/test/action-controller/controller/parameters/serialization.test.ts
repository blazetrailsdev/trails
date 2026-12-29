import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { assertNot } from "@blazetrails/activesupport/testing/assertions";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Parameters } from "../../../../lib/action-controller/metal/strong-parameters.js";

describe("ParametersSerializationTest", () => {
  let oldPermittedParameters: boolean;

  beforeEach(() => {
    oldPermittedParameters = Parameters.permitAllParameters;
    Parameters.permitAllParameters = false;
  });

  afterEach(() => {
    Parameters.permitAllParameters = oldPermittedParameters;
  });

  it("YAML serialization", () => {
    const params = new Parameters({ key: Symbol.for("value") });
    const yamlDump = YAML.dump(params);
    expect(yamlDump).toMatch("--- !ruby/object:ActionController::Parameters");
    expect(yamlDump).toMatch(
      /parameters: !ruby\/hash:ActiveSupport::HashWithIndifferentAccess\n\s+key: :value/,
    );
    expect(yamlDump).toMatch("permitted: false");
  });

  it("YAML deserialization", () => {
    const params = new Parameters({ key: Symbol.for("value") });
    const payload = YAML.dump(params);
    const roundtripped = YAML.unsafeLoad(payload) as Parameters;

    expect(roundtripped.equals(params)).toBe(true);
    assertNot(roundtripped.isPermitted());
  });

  it("YAML backwardscompatible with psych 2.0.8 format", () => {
    const payload = `--- !ruby/hash:ActionController::Parameters
key: :value
`;
    const params = YAML.unsafeLoad(payload) as Parameters;

    expect(params.get("key")).toEqual(Symbol.for("value"));
    assertNot(params.isPermitted());
  });

  it("YAML backwardscompatible with psych 2.0.9+ format", () => {
    const payload = `--- !ruby/hash-with-ivars:ActionController::Parameters
elements:
  key: :value
ivars:
  :@permitted: false
`;
    const params = YAML.unsafeLoad(payload) as Parameters;

    expect(params.get("key")).toEqual(Symbol.for("value"));
    assertNot(params.isPermitted());
  });
});
