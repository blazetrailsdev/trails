import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, it, expect } from "vitest";
import { Message } from "../../../lib/encryption/message.js";
import { Properties } from "../../../lib/encryption/properties.js";

function symbolKeyed(pairs: Record<string, string>): Hash<symbol, string> {
  const hash = new Hash<symbol, string>();
  for (const [k, v] of Object.entries(pairs)) hash.set(Symbol.for(k), v);
  return hash;
}

describe("MessageEqualityTrails", () => {
  it("compares payload and headers", () => {
    const build = () => {
      const message = new Message({ payload: "some payload" });
      message.headers.set(Symbol.for("key_1"), "1");
      return message;
    };
    expect(build().equals(build())).toBe(true);

    const otherPayload = new Message({ payload: "other payload" });
    otherPayload.headers.set(Symbol.for("key_1"), "1");
    expect(build().equals(otherPayload)).toBe(false);

    const otherHeaderValue = new Message({ payload: "some payload" });
    otherHeaderValue.headers.set(Symbol.for("key_1"), "2");
    expect(build().equals(otherHeaderValue)).toBe(false);

    expect(build().equals(new Message({ payload: "some payload" }))).toBe(false);
  });

  it("keeps a nil payload nil and tells it apart from an empty string", () => {
    expect(new Message().payload).toBeNull();
    expect(new Message().equals(new Message({ payload: "" }))).toBe(false);
    expect(new Message().equals(new Message())).toBe(true);
  });

  it("compares string and Buffer payloads on bytes", () => {
    expect(
      new Message({ payload: "hello" }).equals(new Message({ payload: Buffer.from("hello") })),
    ).toBe(true);
    expect(
      new Message({ payload: "hello" }).equals(new Message({ payload: Buffer.from("hellO") })),
    ).toBe(false);
  });

  it("compares any message-like object, without a class guard", () => {
    const message = new Message({ payload: "x" });
    message.headers.set(Symbol.for("iv"), "some iv");
    expect(message.equals({ payload: "x", headers: new Properties({ iv: "some iv" }) })).toBe(true);
    expect(message.equals({ payload: "x", headers: symbolKeyed({ iv: "some iv" }) })).toBe(true);
    expect(message.equals({ payload: "y", headers: symbolKeyed({ iv: "some iv" }) })).toBe(false);
    expect(message.equals({ payload: "x", headers: {} })).toBe(false);
  });

  it("raises on a value that carries no payload, as Ruby's NoMethodError does", () => {
    expect(() => new Message({ payload: "x" }).equals(null as never)).toThrow();
    expect(() => new Message({ payload: "x" }).equals("x" as never)).toThrow();
  });

  it("compares nested Messages in headers by value", () => {
    const build = () => {
      const message = new Message({ payload: "outer" });
      const nested = new Message({ payload: "inner" });
      nested.headers.set(Symbol.for("some_header"), "some value");
      message.headers.set(Symbol.for("other_message"), nested);
      return message;
    };
    expect(build().equals(build())).toBe(true);

    const differentNested = new Message({ payload: "outer" });
    const nested = new Message({ payload: "inner" });
    nested.headers.set(Symbol.for("some_header"), "other value");
    differentNested.headers.set(Symbol.for("other_message"), nested);
    expect(build().equals(differentNested)).toBe(false);
  });

  it("Properties#equals is Hash equality — same size and same per-key values", () => {
    expect(new Properties({ a: "1" }).equals(new Properties({ a: "1" }))).toBe(true);
    expect(new Properties({ a: "1" }).equals(new Properties({ a: "2" }))).toBe(false);
    expect(new Properties({ a: "1" }).equals(new Properties({ b: "1" }))).toBe(false);
    expect(new Properties({ a: "1" }).equals(new Properties({ a: "1", b: "2" }))).toBe(false);
    expect(new Properties({ a: "1", b: "2" }).equals(new Properties({ a: "1" }))).toBe(false);
    expect(new Properties().equals(new Properties())).toBe(true);
    expect(new Properties().equals(null)).toBe(false);
  });

  it("Properties#equals compares against the backing hash, not just a wrapper", () => {
    expect(new Properties({ a: "1" }).equals(symbolKeyed({ a: "1" }))).toBe(true);
    expect(new Properties({ a: "1" }).equals(symbolKeyed({ a: "2" }))).toBe(false);
    expect(new Properties({ a: "1" }).equals(symbolKeyed({ b: "1" }))).toBe(false);
    expect(new Properties({ a: "1" }).equals(symbolKeyed({ a: "1", b: "2" }))).toBe(false);
    expect(new Properties({ a: "1", b: "2" }).equals(symbolKeyed({ a: "1" }))).toBe(false);
    expect(new Properties().equals({})).toBe(true);
    expect(new Properties({ a: "1" }).equals(new Map([[Symbol.for("a"), "1"]]))).toBe(true);
    expect(new Properties({ a: "1" }).equals({ a: "1" })).toBe(false);
  });

  it("Properties#equals is false for a value Ruby's Hash#== rejects outright", () => {
    expect(new Properties({ a: "1" }).equals("a")).toBe(false);
    expect(new Properties({ a: "1" }).equals(5)).toBe(false);
    expect(new Properties({ a: "1" }).equals(new Message({ payload: "a" }))).toBe(false);
  });

  it("Properties#equals compares raw header bytes on value", () => {
    const withBuffer = new Properties({ iv: Buffer.from("some iv") });
    expect(withBuffer.equals(new Properties({ iv: Buffer.from("some iv") }))).toBe(true);
    expect(withBuffer.equals(new Properties({ iv: Buffer.from("other iv") }))).toBe(false);
    expect(withBuffer.equals(new Properties({ iv: "some iv" }))).toBe(true);
  });
});
