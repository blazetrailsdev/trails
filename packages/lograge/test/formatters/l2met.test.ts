import { describe, expect, it } from "vitest";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { L2met } from "../../lib/formatters/l2met.js";
import { aKeyValueFormatter } from "../support/examples.js";

describe("Lograge::Formatters::L2met", () => {
  const payload = () => ({
    custom: "data",
    status: 200,
    method: "GET",
    path: "/",
    controller: "admin/welcome",
    action: "index",
    db: rbDbl2num(20.0),
    view: rbDbl2num(10.0),
    duration: rbDbl2num(30.0),
    cache: rbDbl2num(40.0),
  });

  aKeyValueFormatter(L2met);

  const subject = () => new L2met().call(payload());

  it("includes the 'source' key/value", () => {
    expect(subject()).toContain("source=admin-welcome:index");
  });

  it("does not include the 'controller' key/value", () => {
    expect(subject()).not.toContain("controller=admin/welcome");
  });

  it("does not include the 'action' key/value", () => {
    expect(subject()).not.toContain("action=index");
  });

  it("includes the 'page.duration'", () => {
    expect(subject()).toContain("measure#page.duration=30.00");
  });

  it("includes the 'page.view'", () => {
    expect(subject()).toContain("measure#page.view=10.00");
  });

  it("includes the 'page.db'", () => {
    expect(subject()).toContain("measure#page.db=20.00");
  });

  it("includes the 'page.cache'", () => {
    expect(subject()).toContain("measure#page.cache=40.00");
  });
});
