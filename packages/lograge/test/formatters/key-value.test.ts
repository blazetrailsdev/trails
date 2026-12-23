import { describe, expect, it } from "vitest";
import { KeyValue } from "../../lib/formatters/key-value.js";
import { aKeyValueFormatter } from "../support/examples.js";

describe("Lograge::Formatters::KeyValue", () => {
  const payload = () => ({
    custom: "data",
    status: 200,
    method: "GET",
    path: "/",
    controller: "welcome",
    action: "index",
  });

  const subject = () => new KeyValue().call(payload());

  it("includes the 'controller' key/value", () => {
    expect(subject()).toContain("controller=welcome");
  });

  it("includes the 'action' key/value", () => {
    expect(subject()).toContain("action=index");
  });

  aKeyValueFormatter(KeyValue);
});
