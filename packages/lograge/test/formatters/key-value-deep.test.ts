import { describe, expect, it } from "vitest";
import { KeyValueDeep } from "../../lib/formatters/key-value-deep.js";
import { aKeyValueFormatter } from "../support/examples.js";

describe("Lograge::Formatters::KeyValueDeep", () => {
  const payload = () => ({
    custom: "data",
    status: 200,
    method: "GET",
    path: "/",
    controller: "welcome",
    action: "index",
    params: {
      object: {
        key: "value",
        key_array: [1, "2", 3.4],
      },
    },
  });

  const subject = () => new KeyValueDeep().call(payload());

  it("includes the 'controller' key/value", () => {
    expect(subject()).toContain("controller=welcome");
  });

  it("includes the 'action' key/value", () => {
    expect(subject()).toContain("action=index");
  });

  it("includes the 'params_object_key' key/value", () => {
    expect(subject()).toContain("params_object_key=value");
  });

  it("includes the 'params_object_key_array_1' key/value", () => {
    expect(subject()).toContain("params_object_key_array_1=2");
  });

  it("returns the correct serialization", () => {
    expect(subject()).toEqual(
      "custom=data status=200 method=GET path=/ " +
        "controller=welcome action=index params_object_key=value params_object_key_array_0=1 " +
        "params_object_key_array_1=2 params_object_key_array_2=3.40",
    );
  });

  aKeyValueFormatter(KeyValueDeep);
});
