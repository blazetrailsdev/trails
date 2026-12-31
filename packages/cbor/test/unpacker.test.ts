import { beforeEach, describe, expect, it } from "vitest";
import { EOFError, Hash, rbEqual } from "@blazetrails/ruby-compat";
import { CBOR as MessagePack } from "../lib/index.js";

const { Packer, Unpacker } = MessagePack;
const bin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function sampleRaw(times: number): Uint8Array {
  const one = MessagePack.pack(sampleObject());
  const raw = new Uint8Array(one.length * times);
  for (let i = 0; i < times; i++) raw.set(one, i * one.length);
  return raw;
}

const split = (raw: Uint8Array) => Array.from(raw, (b) => Uint8Array.of(b));

function sampleObject(): unknown[] {
  const hash = new Hash<unknown, unknown>();
  hash.set(["a", "b"], ["c", "d"]);
  return [1024, hash, ["e", "f"], "d", 70000, 4.12, 1.5, 1.5, 1.5];
}

describe("Unpacker", () => {
  let unpacker: InstanceType<typeof Unpacker>;
  let packer: InstanceType<typeof Packer>;

  beforeEach(() => {
    unpacker = new Unpacker();
    packer = new Packer();
  });

  it("read_array_header succeeds", () => {
    unpacker.feed(bin("\x81"));
    expect(unpacker.readArrayHeader()).toBe(1);
  });

  it("read_array_header fails", () => {
    unpacker.feed(bin("\xa1"));
    expect(() => {
      unpacker.readArrayHeader();
    }).toThrow(MessagePack.TypeError);
  });

  it("read_array_header converts an array to value sequence", () => {
    packer.writeArrayHeader(2);
    packer.write("e");
    packer.write(1);
    const unpacker = new Unpacker();
    unpacker.feed(packer.toString());
    expect(unpacker.readArrayHeader()).toBe(2);
    expect(unpacker.read()).toBe("e");
    expect(unpacker.read()).toBe(1);
  });

  it("read_map_header succeeds", () => {
    unpacker.feed(bin("\xa1"));
    expect(unpacker.readMapHeader()).toBe(1);
  });

  it("read_map_header converts an map to key-value sequence", () => {
    packer.writeMapHeader(1);
    packer.write("k");
    packer.write("v");
    const unpacker = new Unpacker();
    unpacker.feed(packer.toString());
    expect(unpacker.readMapHeader()).toBe(1);
    expect(unpacker.read()).toBe("k");
    expect(unpacker.read()).toBe("v");
  });

  it("read_map_header fails", () => {
    unpacker.feed(bin("\x81"));
    expect(() => {
      unpacker.readMapHeader();
    }).toThrow(MessagePack.TypeError);
  });

  it("skip_nil succeeds", () => {
    unpacker.feed(bin("\xf6"));
    expect(unpacker.skipNil()).toBe(true);
  });

  it("skip_nil fails", () => {
    unpacker.feed(bin("\x80"));
    expect(unpacker.skipNil()).toBe(false);
  });

  it("skip skips objects", () => {
    packer.write(1);
    packer.write(2);
    packer.write(3);
    packer.write(4);
    packer.write(5);

    const unpacker = new Unpacker(packer.buffer);

    expect(unpacker.read()).toBe(1);
    unpacker.skip();
    expect(unpacker.read()).toBe(3);
    unpacker.skip();
    expect(unpacker.read()).toBe(5);
  });

  it("read raises EOFError", () => {
    expect(() => {
      unpacker.read();
    }).toThrow(EOFError);
  });

  it("skip raises EOFError", () => {
    expect(() => {
      unpacker.skip();
    }).toThrow(EOFError);
  });

  it("skip_nil raises EOFError", () => {
    expect(() => {
      unpacker.skipNil();
    }).toThrow(EOFError);
  });

  it("sample object OK", () => {
    const obj2 = MessagePack.unpack(MessagePack.pack(sampleObject()));
    expect(rbEqual(obj2, sampleObject())).toBe(true);
  });

  it("feed and each continue internal state", () => {
    const raw = sampleRaw(4);
    const objects: unknown[] = [];

    for (const b of split(raw)) {
      unpacker.feed(b);
      unpacker.each((c) => {
        objects.push(c);
      });
    }

    expect(rbEqual(objects, Array.from({ length: 4 }, sampleObject))).toBe(true);
  });

  it("feed_each continues internal state", () => {
    const raw = sampleRaw(4);
    const objects: unknown[] = [];

    for (const b of split(raw)) {
      unpacker.feedEach(b, (c) => {
        objects.push(c);
      });
    }

    expect(rbEqual(objects, Array.from({ length: 4 }, sampleObject))).toBe(true);
  });

  it("reset clears internal buffer", () => {
    unpacker.feed(bin("\x91"));
    unpacker.reset();
    unpacker.feed(bin("\x01"));

    expect(Array.from(unpacker.each(), (x) => x)).toEqual([1]);
  });

  it("reset clears internal state", () => {
    unpacker.feed(bin("\x91"));
    expect(Array.from(unpacker.each(), (x) => x)).toEqual([]);

    unpacker.reset();

    unpacker.feed(bin("\x01"));
    expect(Array.from(unpacker.each(), (x) => x)).toEqual([1]);
  });

  it("buffer", () => {
    const o1 = unpacker.buffer;
    unpacker.buffer.append("frsyuki");
    expect(unpacker.buffer.toString()).toEqual(bin("frsyuki"));
    expect(unpacker.buffer).toBe(o1);
  });

  it("frozen short strings", () => {
    const raw = sampleRaw(1);
    expect(() => {
      unpacker.feedEach(raw, () => {});
    }).not.toThrow();
  });

  it("frozen long strings", () => {
    const raw = sampleRaw(10240);
    expect(() => {
      unpacker.feedEach(raw, () => {});
    }).not.toThrow();
  });

  it("read raises level stack too deep error", () => {
    for (let i = 0; i < 512; i++) packer.writeArrayHeader(1);
    packer.write(null);

    const unpacker = new Unpacker(packer.buffer);
    expect(() => {
      unpacker.read();
    }).toThrow(MessagePack.StackError);
  });

  it("skip raises level stack too deep error", () => {
    for (let i = 0; i < 512; i++) packer.writeArrayHeader(1);
    packer.write(null);

    const unpacker = new Unpacker(packer.buffer);
    expect(() => {
      unpacker.skip();
    }).toThrow(MessagePack.StackError);
  });

  it("read raises invalid byte error", () => {
    unpacker.feed(bin("\xdf"));
    expect(() => {
      unpacker.read();
    }).toThrow(MessagePack.MalformedFormatError);
  });

  it("skip raises invalid byte error", () => {
    unpacker.feed(bin("\xdf"));
    expect(() => {
      unpacker.skip();
    }).toThrow(MessagePack.MalformedFormatError);
  });

  it("gc mark", () => {
    const raw = sampleRaw(4);

    let n = 0;
    for (const b of split(raw)) {
      unpacker.feedEach(b, (o) => {
        expect(rbEqual(o, sampleObject())).toBe(true);
        n += 1;
      });
    }

    expect(n).toBe(4);
  });

  it("buffer", () => {
    const orig = "a".repeat(32 * 1024 * 4);
    const raw = MessagePack.pack(orig);

    const n = 655;
    let times = Math.floor(raw.length / n);
    // eslint-disable-next-line vitest/no-conditional-in-test
    if (raw.length % n !== 0) times += 1;

    let off = 0;
    let parsed = false;

    for (let i = 0; i < times; i++) {
      expect(parsed).toBe(false);

      const seg = raw.subarray(off, off + n);
      off += seg.length;

      unpacker.feedEach(seg, (obj) => {
        expect(parsed).toBe(false);
        expect(obj).toBe(orig);
        parsed = true;
      });
    }

    expect(parsed).toBe(true);
  });
});
