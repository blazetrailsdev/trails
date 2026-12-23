import { describe, expect, it } from "vitest";
import { Logstash } from "../../lib/formatters/logstash.js";

describe("Lograge::Formatters::Logstash", () => {
  const payload = () => ({
    custom: "data",
    status: 200,
    method: "GET",
    path: "/",
    controller: "welcome",
    action: "index",
  });

  const subject = () => new Logstash().call(payload());

  it("includes the 'custom' key/value", () => {
    expect(subject()).toMatch(/"custom":"data"/);
  });

  it("includes the 'status' key/value", () => {
    expect(subject()).toMatch(/"status":200/);
  });

  it("includes the 'method' key/value", () => {
    expect(subject()).toMatch(/"method":"GET"/);
  });

  it("includes the 'path' key/value", () => {
    expect(subject()).toMatch(/"path":"\/"/);
  });

  it("includes the 'controller' key/value", () => {
    expect(subject()).toMatch(/"controller":"welcome"/);
  });

  it("includes the 'action' key/value", () => {
    expect(subject()).toMatch(/"action":"index"/);
  });
});
