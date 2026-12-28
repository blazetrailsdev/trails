import { describe, expect, it } from "vitest";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { JSON } from "@blazetrails/ruby-compat/json";
import { b } from "@blazetrails/ruby-compat/string/b";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { Json } from "../../lib/formatters/json.js";
import { hashOf } from "../support/hash.js";

describe("Lograge::Formatters::Json", () => {
  const replacement = "\uFFFD";
  const subject = new Json();

  it("serializes custom attributes", () => {
    const deserializedOutput = JSON.parse(subject.call({ custom: "data" }));
    expect(deserializedOutput).toEqual({ custom: "data" });
  });

  it("serializes non-ASCII binary strings instead of raising", () => {
    const output = subject.call({ status: 500, error: b("StandardError: 不正な値です。") });
    expect(JSON.parse(output)).toEqual({ status: 500, error: "StandardError: 不正な値です。" });
  });

  it("serializes invalid UTF-8 strings instead of raising", () => {
    const email = forceEncoding(Uint8Array.from([0xff, ...b("@example.com")]), Encoding.UTF_8);
    const output = subject.call({ params: { email } });
    expect(JSON.parse(output)).toEqual({ params: { email: `${replacement}@example.com` } });
  });

  it("serializes keys that collide once stringified instead of raising", () => {
    const data = hashOf([Symbol.for("status"), 200], ["status", "ok"]);
    expect(JSON.parse(subject.call(data))).toEqual({ status: "ok" });
  });
});
