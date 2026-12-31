import { beforeEach, describe, expect, it } from "vitest";
import { Hash, rbCString, rbFSend, rbObjClass, StringIO } from "@blazetrails/ruby-compat";
import { CBOR as MessagePack } from "../lib/index.js";

const { Packer } = MessagePack;
const bin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const toCbor = (obj: unknown, ...io: unknown[]) => rbFSend(obj, "toCbor", ...io);

describe("Packer", () => {
  let packer: InstanceType<typeof Packer>;

  beforeEach(() => {
    packer = new Packer();
  });

  it("initialize", () => {
    new Packer();
    new Packer(null);
    new Packer(new StringIO());
    new Packer({});
    new Packer(new StringIO(), {});
  });

  it("write", () => {
    packer.write([]);
    expect(packer.toString()).toEqual(bin("\x80"));
  });

  it("write_nil", () => {
    packer.writeNil();
    expect(packer.toString()).toEqual(bin("\xf6"));
  });

  it("write_array_header 0", () => {
    packer.writeArrayHeader(0);
    expect(packer.toString()).toEqual(bin("\x80"));
  });

  it("write_array_header 1", () => {
    packer.writeArrayHeader(1);
    expect(packer.toString()).toEqual(bin("\x81"));
  });

  it("write_map_header 0", () => {
    packer.writeMapHeader(0);
    expect(packer.toString()).toEqual(bin("\xa0"));
  });

  it("write_map_header 1", () => {
    packer.writeMapHeader(1);
    expect(packer.toString()).toEqual(bin("\xa1"));
  });

  it("flush", () => {
    const io = new StringIO(new Uint8Array(0));
    const pk = new Packer(io);
    pk.writeNil();
    pk.flush();
    expect(pk.toString()).toEqual(bin(""));
    expect(io.string()).toEqual(bin("\xf6"));
  });

  it("buffer", () => {
    const o1 = packer.buffer;
    packer.buffer.append("frsyuki");
    expect(packer.buffer.toString()).toEqual(bin("frsyuki"));
    expect(packer.buffer).toBe(o1);
  });

  it("to_cbor returns String", () => {
    expect(rbObjClass(toCbor(null))).toBe(rbCString);
    expect(rbObjClass(toCbor(true))).toBe(rbCString);
    expect(rbObjClass(toCbor(false))).toBe(rbCString);
    expect(rbObjClass(toCbor(1))).toBe(rbCString);
    expect(rbObjClass(toCbor(new Number(1.0)))).toBe(rbCString);
    expect(rbObjClass(toCbor(""))).toBe(rbCString);
    expect(rbObjClass(toCbor(new Hash()))).toBe(rbCString);
    expect(rbObjClass(toCbor([]))).toBe(rbCString);
  });

  class CustomPack01 {
    toCbor(pk: unknown = null): unknown {
      if (!(pk instanceof MessagePack.Packer)) return MessagePack.pack(this, pk);
      pk.writeArrayHeader(2);
      pk.write(1);
      pk.write(2);
      return pk;
    }
  }

  class CustomPack02 {
    toCbor(pk: unknown = null): unknown {
      return toCbor([1, 2], pk);
    }
  }

  it("calls custom to_cbor method", () => {
    expect(MessagePack.pack(new CustomPack01())).toEqual(toCbor([1, 2]));
    expect(MessagePack.pack(new CustomPack02())).toEqual(toCbor([1, 2]));
    expect(new CustomPack01().toCbor()).toEqual(toCbor([1, 2]));
    expect(new CustomPack02().toCbor()).toEqual(toCbor([1, 2]));
  });

  it("calls custom to_cbor method with io", () => {
    const s01 = new StringIO(new Uint8Array(0));
    MessagePack.pack(new CustomPack01(), s01);
    expect(s01.string()).toEqual(toCbor([1, 2]));

    const s02 = new StringIO(new Uint8Array(0));
    MessagePack.pack(new CustomPack02(), s02);
    expect(s02.string()).toEqual(toCbor([1, 2]));

    const s03 = new StringIO(new Uint8Array(0));
    new CustomPack01().toCbor(s03);
    expect(s03.string()).toEqual(toCbor([1, 2]));

    const s04 = new StringIO(new Uint8Array(0));
    new CustomPack02().toCbor(s04);
    expect(s04.string()).toEqual(toCbor([1, 2]));
  });
});
