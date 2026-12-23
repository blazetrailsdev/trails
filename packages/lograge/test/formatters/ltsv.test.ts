import { describe, expect, it } from "vitest";
import { LTSV } from "../../lib/formatters/ltsv.js";

describe("Lograge::Formatters::LTSV", () => {
  const payload = () => ({
    custom: "data",
    status: 200,
    method: "GET",
    path: "/",
    controller: "welcome",
    action: "index",
    will_escaped: "\\t",
  });

  const subject = () => new LTSV().call(payload());

  it("includes the 'controller' key:value", () => {
    expect(subject()).toContain("controller:welcome");
  });

  it("includes the 'action' key:value", () => {
    expect(subject()).toContain("action:index");
  });

  it("escapes escape sequences as value", () => {
    expect(subject()).toContain("will_escaped:\\t");
  });

  it("is separated by hard tabs", () => {
    expect(subject().split("\t").length).toEqual(Object.keys(payload()).length);
  });

  describe("when the error contains hard tabs, newlines or backslashes", () => {
    const payload = () => ({
      status: 500,
      error: "RuntimeError: broke\there\nand here\\",
    });

    const subject = () => new LTSV().call(payload());

    it("escapes them so the record stays a single field-separated line", () => {
      expect(subject()).toEqual("status:500\terror:'RuntimeError: broke\\there\\nand here\\\\'");
    });
  });
});
