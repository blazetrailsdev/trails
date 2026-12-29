import { Message, SolidCable } from "@blazetrails/solid-cable";
import { describe, expectTypeOf, it } from "vitest";

describe("SolidCable", () => {
  it("answers its settings", () => {
    expectTypeOf(SolidCable.isAutotrim()).toEqualTypeOf<boolean>();
    expectTypeOf(SolidCable.trimBatchSize()).toEqualTypeOf<number>();
    expectTypeOf(Message.broadcast("chat", "hi")).not.toBeAny();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 1, expected 2)
    Message.broadcast("chat");
  });
});
