import { MessagePack } from "@blazetrails/msgpack";
import { describe, expectTypeOf, it } from "vitest";

describe("MessagePack", () => {
  it("packs to bytes, and unpacks to anything", () => {
    expectTypeOf(MessagePack.pack({ hello: "world" })).toEqualTypeOf<Uint8Array>();
    expectTypeOf(MessagePack.unpack(new Uint8Array())).toEqualTypeOf<unknown>();
  });

  it("answers bytes or nil where it is given an io", () => {
    expectTypeOf(MessagePack.pack(1, { write() {} })).toEqualTypeOf<Uint8Array | null>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..3)
    MessagePack.pack();
  });
});
