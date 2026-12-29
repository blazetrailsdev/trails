import { MiniMime } from "@blazetrails/mini-mime";
import { describe, expectTypeOf, it } from "vitest";

describe("MiniMime", () => {
  it("answers the info, or nil", () => {
    const info = MiniMime.lookupByFilename("a.txt");
    expectTypeOf(info?.contentType).toEqualTypeOf<string | undefined>();
    expectTypeOf(info?.isBinary()).toEqualTypeOf<boolean | undefined>();
    expectTypeOf(MiniMime.lookupByExtension("txt")).toEqualTypeOf(info);
    expectTypeOf(MiniMime.lookupByContentType("text/plain")).toEqualTypeOf(info);
    // @ts-expect-error the lookup answers nil for an extension it does not know
    void MiniMime.lookupByExtension("nope").contentType;
  });

  it("rejects a file name that is not a string", () => {
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    MiniMime.lookupByFilename(1);
  });
});
