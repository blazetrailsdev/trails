import { CBOR } from "@blazetrails/cbor";
import { describe, expectTypeOf, it } from "vitest";

describe("CBOR", () => {
  it("encodes to bytes, and decodes to anything", () => {
    expectTypeOf(CBOR.encode({ fmt: "none" })).toEqualTypeOf<Uint8Array>();
    expectTypeOf(CBOR.decode(new Uint8Array())).toEqualTypeOf<unknown>();
    expectTypeOf(CBOR.encode(1, { write() {} })).toEqualTypeOf<Uint8Array | null>();
  });

  it("takes the options the gem reads", () => {
    CBOR.decode(new Uint8Array(), { symbolizeKeys: true });
    CBOR.decode(new Uint8Array(), { reconstructFromTags: [CBOR.TAG_URI, CBOR.TAG_REGEXP] });
    CBOR.decode(new Uint8Array(), ":keysAsSymbols");
    // @ts-expect-error Ruby raises ArgumentError: expected Hash but found Symbol.
    CBOR.decode(new Uint8Array(), ":foobar");
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (0 for 1..2)
    CBOR.encode();
  });

  it("carries the type of a tagged value", () => {
    expectTypeOf(new CBOR.Tagged(4711, "a").value).toEqualTypeOf<string>();
    expectTypeOf(new CBOR.Simple(19).value).toEqualTypeOf<number>();
  });
});
