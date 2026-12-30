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

class Point {
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}
}

describe("Factory#registerType", () => {
  const factory = new MessagePack.Factory();

  it("types the packer's argument by the class, and the unpacker's", () => {
    factory.registerType(1, Point, {
      packer: (point) => MessagePack.pack([point.x, point.y]),
      unpacker: (data) => expectTypeOf(data).toEqualTypeOf<Uint8Array>(),
    });
    factory.registerType(2, Point, { packer: (point: Point) => String(point.x) });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'z' for a Point
    factory.registerType(3, Point, { packer: (point) => point.z });
  });

  it("gives a recursive type the packer and the unpacker", () => {
    factory.registerType(4, Point, {
      recursive: true,
      packer: (point, packer) => packer.write(point.x),
      unpacker: (unpacker) => unpacker.read(),
    });
  });
});
