import type { SafeBuffer } from "@blazetrails/activesupport";
import { Turbo } from "@blazetrails/turbo";
import { describe, expectTypeOf, it } from "vitest";

type TagBuilder = InstanceType<NonNullable<typeof Turbo.Streams.TagBuilder>>;

declare const turboStream: TagBuilder;

describe("TagBuilder", () => {
  it("answers a stream tag, once its content has rendered", () => {
    expectTypeOf(turboStream.append("messages", "<div></div>")).toEqualTypeOf<
      Promise<SafeBuffer>
    >();
    expectTypeOf(turboStream.replace("clearance_5", { partial: "clearance" })).toEqualTypeOf<
      Promise<SafeBuffer>
    >();
    expectTypeOf(turboStream.remove("clearance_5")).toEqualTypeOf<Promise<SafeBuffer>>();
    expectTypeOf(turboStream.refresh()).toEqualTypeOf<SafeBuffer>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    turboStream.remove();
  });
});

describe("Turbo", () => {
  it("answers what its block does", () => {
    expectTypeOf(Turbo.withRequestId("1", () => 1)).toEqualTypeOf<number>();
    expectTypeOf(Turbo.signedStreamVerifierKey()).toEqualTypeOf<string | Uint8Array>();
  });
});
