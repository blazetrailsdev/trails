import { describe, expect, it } from "vitest";
import { b } from "@blazetrails/ruby-compat/string/b";
import { Cee } from "../../lib/formatters/cee.js";

describe("Lograge::Formatters::Cee", () => {
  const subject = new Cee();

  it("prepends the output with @cee", () => {
    expect(subject.call({})).toMatch(/^@cee/);
  });

  it("serializes custom attributes", () => {
    expect(subject.call({ custom: "data" })).toMatch('{"custom":"data"}');
  });

  it("serializes non-ASCII binary strings instead of raising", () => {
    expect(subject.call({ error: b("不正な値です。") })).toEqual(
      '@cee: {"error":"不正な値です。"}',
    );
  });
});
