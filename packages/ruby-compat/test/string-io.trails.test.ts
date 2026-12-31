import { describe, expect, it } from "vitest";
import { Encoding } from "../lib/encoding.js";
import { Errno } from "../lib/errno.js";
import { ArgumentError } from "../lib/argument-error.js";
import { IOError } from "../lib/io-error.js";
import { StringIO } from "../lib/string-io.js";
import { b } from "../lib/string/b.js";
import { rbObjDup } from "../lib/include.js";
import { rbInspect } from "../lib/object.js";

describe("StringIO", () => {
  it("reads the buffer forward and reports eof", () => {
    const io = new StringIO("abc");
    expect(io.read(2)).toEqual(b("ab"));
    expect(io.read()).toBe("c");
    expect(io.isEof()).toBe(true);
    expect(io.read()).toBe("");
    expect(io.read(1)).toBe(null);
  });

  it("raises for a negative length", () => {
    expect(() => new StringIO("abc").read(-5)).toThrow(
      new ArgumentError("negative length -5 given"),
    );
  });

  it("rewinds to the start", () => {
    const io = new StringIO("abc");
    io.read();
    io.rewind();
    expect(io.read()).toBe("abc");
  });

  it("answers string and size regardless of position", () => {
    const io = new StringIO("abc");
    io.read();
    expect(io.string()).toBe("abc");
    expect(io.size()).toBe(3);
  });

  it("counts bytes, not code points, in a binary string", () => {
    const io = new StringIO(Uint8Array.of(0xff));
    expect(io.size()).toBe(1);
    expect(io.read()).toEqual(Uint8Array.of(0xff));
  });

  it("writes from the current position", () => {
    const io = new StringIO("ab");
    expect(io.write("cd")).toBe(2);
    expect(io.string()).toBe("cd");

    const io2 = new StringIO("abcdef");
    io2.read(2);
    io2.write("XY");
    expect(io2.string()).toBe("abXYef");

    const io3 = new StringIO("ab");
    io3.read();
    io3.write("Z");
    expect(io3.string()).toBe("abZ");
  });

  it("writes into the bytes a caller holds", () => {
    const io = new StringIO<Uint8Array>(new Uint8Array(0));
    io.write("abc");
    const held = io.string();
    io.rewind();
    io.write("XY");
    expect(held).toEqual(b("XYc"));
    expect(io.string()).toBe(held);
  });

  it("copies the bytes it is given to write", () => {
    const given = b("abc");
    const io = new StringIO<Uint8Array>(new Uint8Array(0));
    io.write(given);
    given[0] = 0x7a;
    expect(io.string()).toEqual(b("abc"));
  });

  it("answers written text, invalid bytes and a byte-order mark included", () => {
    const io = new StringIO();
    io.write("\u{feff}café\n\udcff");
    expect(io.string()).toBe("\u{feff}café\n\udcff");
    io.rewind();
    expect(io.gets()).toBe("\u{feff}café\n");
    expect(io.gets()).toBe("\udcff");
  });

  it("closes", () => {
    const io = new StringIO();
    expect(io.isClosed()).toBe(false);
    io.close();
    expect(io.isClosed()).toBe(true);
  });
  it("round-trips an arbitrary byte sequence through read, sizing it in bytes", () => {
    const bytes = Array.from({ length: 256 }, (_, i) => i);
    const io = new StringIO(Uint8Array.from(bytes));

    expect(io.size()).toBe(256);
    expect(Array.from(io.read())).toEqual(bytes);
  });
  it("puts writes each argument on its own line, appending a newline only when absent", () => {
    const io = new StringIO();
    expect(io.puts("a\n", "b")).toBe(null);
    expect(io.string()).toBe("a\nb\n");
  });

  it("puts with no arguments or nil writes a bare newline", () => {
    const io = new StringIO();
    io.puts();
    io.puts(null);
    expect(io.string()).toBe("\n\n");
  });

  it("puts flattens an array and writes nothing for an empty one", () => {
    const io = new StringIO();
    io.puts([]);
    expect(io.string()).toBe("");
    io.puts([1, [2, 3]]);
    expect(io.string()).toBe("1\n2\n3\n");
  });

  it("puts writes [...] for a self-referential array", () => {
    const io = new StringIO();
    const ary: unknown[] = [1];
    ary.push(ary);
    io.puts(ary);
    expect(io.string()).toBe("1\n[...]\n");
  });

  it("set_encoding reads back the bytes write was handed unmodified", () => {
    const bytes = Array.from({ length: 256 }, (_, i) => i);
    const io = new StringIO();
    expect(io.setEncoding(Encoding.BINARY)).toBe(io);
    io.write(Uint8Array.from(bytes));
    io.rewind();
    expect(Array.from(io.read() as unknown as Uint8Array)).toEqual(bytes);
  });

  it("set_encoding accepts an encoding name and raises on an unknown one", () => {
    const io = new StringIO();
    expect(io.setEncoding("BINARY")).toBe(io);
    expect(() => io.setEncoding("no-such-encoding")).toThrow(
      "unknown encoding name - no-such-encoding",
    );
  });
});

describe("StringIO#initialize_copy", () => {
  it("shares the buffer and position with the original", () => {
    const io = new StringIO("abc");
    const dup = rbObjDup(io);
    expect(dup.read(1)).toEqual(b("a"));
    expect(io.read()).toBe("bc");
    dup.write("d");
    expect(io.string()).toBe("abcd");
  });
});

describe("StringIO#inspect", () => {
  it("lists no instance variables", () => {
    expect(rbInspect(new StringIO("secret"))).toMatch(/^#<StringIO:0x[0-9a-f]+>$/);
  });
});

describe("StringIO#closed_write?", () => {
  it("answers closed_write? once the write side is closed", () => {
    const io = new StringIO("body");
    expect(io.isClosedWrite()).toBe(false);
    io.closeWrite();
    expect(io.isClosedWrite()).toBe(true);
    expect(io.isClosed()).toBe(false);
    expect(io.read()).toBe("body");
  });
});

describe("StringIO#truncate", () => {
  it("test_truncate", () => {
    const io = new StringIO("");
    io.puts("abc");
    expect(io.truncate(0)).toBe(0);
    io.puts("def");
    expect(io.string()).toBe("\0\0\0\0def\n");
    expect(() => io.truncate(-1)).toThrow(Errno.EINVAL);
    expect(io.truncate(10)).toBe(0);
    expect(io.string()).toBe("\0\0\0\0def\n\0\0");
  });

  it("raises IOError once the write side is closed", () => {
    const io = new StringIO("abc");
    io.closeWrite();
    expect(() => io.truncate(0)).toThrow(IOError);
  });
});

describe("StringIO.new with a mode", () => {
  it("opens read-only and binary for rb", () => {
    const io = new StringIO<Uint8Array>(new Uint8Array([1, 2]), "rb");
    expect(io.read(2)).toEqual(new Uint8Array([1, 2]));
    expect(io.isClosedWrite()).toBe(true);
    expect(() => io.write("x")).toThrow(IOError);
  });

  it("truncates and is write-only for w", () => {
    const io = new StringIO("abc", "w");
    expect(io.string()).toBe("");
    io.write("x");
    expect(io.string()).toBe("x");
    expect(() => io.read()).toThrow(IOError);
    expect(() => io.gets()).toThrow(IOError);
    expect(() => io.isEof()).toThrow(IOError);
    expect(() => io.each(() => {})).toThrow(IOError);
  });

  it("writes at the end for a", () => {
    const io = new StringIO("abc", "a");
    io.write("d");
    expect(io.string()).toBe("abcd");
  });

  it("rejects an invalid mode", () => {
    expect(() => new StringIO("abc", "q")).toThrow(ArgumentError);
  });

  it("iterates the lines from the position", () => {
    const io = new StringIO("one\ntwo\nthree");
    io.gets();
    expect([...io]).toEqual(["two\n", "three"]);
    expect(io.isEof()).toBe(true);
    expect(() => [...new StringIO("", "w")]).toThrow(IOError);
  });
});
