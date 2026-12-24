import { describe, expect, it } from "vitest";

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { File } from "../lib/file.js";
import { StringIO } from "../lib/string-io.js";
import { Zlib } from "../lib/zlib.js";
import { GzipWriter } from "../lib/zlib-adapter.js";

/**
 * Expected values are MRI's, from
 * `ruby -rzlib -e 'puts Zlib.crc32(...)'` against
 * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:507`.
 */
describe("Zlib.crc32", () => {
  it("answers 0 for no argument and for the empty string", () => {
    expect(Zlib.crc32()).toBe(0);
    expect(Zlib.crc32("")).toBe(0);
  });

  it("answers MRI's checksum for an ASCII string", () => {
    expect(Zlib.crc32("hello")).toBe(907060870);
    expect(Zlib.crc32("The quick brown fox")).toBe(3074782430);
    expect(Zlib.crc32("blog_development")).toBe(434552276);
    expect(Zlib.crc32("logo.png")).toBe(2915011424);
  });

  it("checksums the bytes of a multibyte string", () => {
    expect(Zlib.crc32("héllo")).toBe(2654700086);
  });

  it("continues from the given crc", () => {
    expect(Zlib.crc32("abc", 42)).toBe(16679668);
    expect(Zlib.crc32("lo", Zlib.crc32("hel"))).toBe(Zlib.crc32("hello"));
  });
});

/**
 * `Zlib::GzipWriter.open` / `Zlib::GzipReader.open`
 * (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3661,3871`, both `gzfile_s_open`), the pair
 * `SchemaCache.read` and `#dump_to` open a `.gz` through.
 */
describe("Zlib::Deflate.deflate", () => {
  it("compresses at the level it is given", () => {
    expect(Zlib.Deflate.deflate("aaaaaaaaaa", Zlib.NO_COMPRESSION)).toEqual(
      Uint8Array.of(
        120,
        1,
        1,
        10,
        0,
        245,
        255,
        97,
        97,
        97,
        97,
        97,
        97,
        97,
        97,
        97,
        97,
        20,
        225,
        3,
        203,
      ),
    );
  });
});

describe("Zlib::GzipFile.open", () => {
  it("round-trips a string through a gzip file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-zlib-"));
    try {
      const filename = join(dir, "schema_cache.json.gz");
      await Zlib.GzipWriter.open(filename, (gz) => gz.write('{"version":1}'));

      expect(await Zlib.GzipReader.open(filename, (gz) => gz.read())).toBe('{"version":1}');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("streams a payload spanning many writes and read chunks", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-zlib-"));
    try {
      const filename = join(dir, "large.gz");
      const lines = Array.from({ length: 5000 }, (_, i) => `line ${i} ${Math.sin(i)}\n`);
      await Zlib.GzipWriter.open(filename, (gz) => {
        for (const line of lines) gz.write(line);
      });

      expect(File.size(filename) > 2048).toBe(true);
      expect(await Zlib.GzipReader.open(filename, (gz) => gz.read())).toBe(lines.join(""));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("answers an empty string once the stream is read to the end", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-zlib-"));
    try {
      const filename = join(dir, "twice.gz");
      await Zlib.GzipWriter.open(filename, (gz) => gz.write("once"));

      expect(
        await Zlib.GzipReader.open(filename, async (gz) => [await gz.read(), await gz.read()]),
      ).toEqual(["once", ""]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses mtime= once the header is written", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-zlib-"));
    try {
      await Zlib.GzipWriter.open(join(dir, "late.gz"), (gz) => {
        gz.write("x");
        expect(() => {
          gz.mtime = 0;
        }).toThrow(Zlib.GzipFile.Error);
      });
      const seam = new GzipWriter({ write() {} });
      seam.write(new Uint8Array([120]));
      expect(() => {
        seam.mtime = 0;
      }).toThrow("header is already written");
      await seam.finish();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("closes the stream on the way out of the block", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-zlib-"));
    try {
      const filename = join(dir, "empty.gz");
      await Zlib.GzipWriter.open(filename, (gz) => gz.write(""));

      expect(File.size(filename) > 0).toBe(true);
      expect(await Zlib.GzipReader.open(filename, (gz) => gz.read())).toBe("");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not close again a stream the block closed itself", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-zlib-"));
    try {
      const implicit = join(dir, "implicit.gz");
      const explicit = join(dir, "explicit.gz");
      await Zlib.GzipWriter.open(implicit, (gz) => {
        gz.mtime = 0;
        gz.write('{"version":1}');
      });
      await Zlib.GzipWriter.open(explicit, async (gz) => {
        gz.mtime = 0;
        gz.write('{"version":1}');
        gz.close();
      });

      expect(File.size(explicit)).toBe(File.size(implicit));
      expect(await Zlib.GzipReader.open(explicit, (gz) => gz.read())).toBe('{"version":1}');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/**
 * `gzfile_write` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2808-2820`), `gzfile_read`
 * (`zlib.c:2894`) and `gzfile_check_footer` (`zlib.c:2780-2805`), checked against
 * `ruby -rzlib -rstringio`.
 */
describe("Zlib::GzipWriter and GzipReader streaming", () => {
  const gzipped = (payload: string): Uint8Array => {
    const io = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(io);
    gz.write(payload);
    gz.finish();
    return io.string();
  };

  it("hands the io the compressed bytes when a sync write returns", () => {
    const io = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(io);
    gz.sync = true;
    gz.write("hello");
    const written = io.string().length;
    gz.write(" world");

    expect(written > 10).toBe(true);
    expect(io.string().length > written).toBe(true);
  });

  it("reads a length at a time, answering nil at the end", async () => {
    const gz = new Zlib.GzipReader(new StringIO(gzipped("hello world")));

    expect([gz.read(5), gz.read(100), gz.read(1)]).toEqual(["hello", " world", null]);
    gz.close();
  });

  it("raises NoFooter, CRCError and LengthError at the footer", async () => {
    const bytes = gzipped("hello world");
    const truncated = bytes.slice(0, bytes.length - 8);
    const badCrc = bytes.slice();
    badCrc[bytes.length - 8] ^= 0xff;
    const badLength = bytes.slice();
    badLength[bytes.length - 4] ^= 0xff;

    const noFooter = new Zlib.GzipReader(new StringIO(truncated));
    expect(noFooter.read(100)).toBe("hello world");
    expect(() => noFooter.read(1)).toThrow(new Zlib.GzipFile.NoFooter("footer is not found"));
    const crcError = new Zlib.GzipReader(new StringIO(badCrc));
    expect(crcError.read(100)).toBe("hello world");
    expect(() => crcError.read(1)).toThrow(Zlib.GzipFile.CRCError);
    const gz = new Zlib.GzipReader(new StringIO(badLength));
    gz.read();
    expect(() => gz.close()).toThrow("invalid compressed data -- length error");
  });
});

describe("Zlib::GzipReader header", () => {
  it("skips the ORIG_NAME and COMMENT fields MRI's writer sets", async () => {
    const io = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(io);
    gz.write("named");
    gz.finish();
    const plain = io.string();
    const named = new Uint8Array([
      ...plain.subarray(0, 3),
      0x18,
      ...plain.subarray(4, 10),
      ...new TextEncoder().encode("a.txt\0note\0"),
      ...plain.subarray(10),
    ]);

    expect(await Zlib.GzipReader.wrap(new StringIO(named), (r) => r.read())).toBe("named");
  });
});

describe("Zlib::GzipReader.wrap", () => {
  const zipped = (): StringIO<Uint8Array> => {
    const io = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(io);
    gz.write("body");
    gz.finish();
    return new StringIO(io.string());
  };

  it("answers the block's own value and closes the reader after it", () => {
    let reader: InstanceType<typeof Zlib.GzipReader> | undefined;
    const read = Zlib.GzipReader.wrap(zipped(), (gz) => (reader = gz).read());
    expect(read).toBe("body");
    expect(() => reader!.read()).toThrow(Zlib.GzipFile.Error);
  });

  it("closes the reader once an async block settles", async () => {
    let reader: InstanceType<typeof Zlib.GzipReader> | undefined;
    const read = Zlib.GzipReader.wrap(zipped(), async (gz) => {
      reader = gz;
      await Promise.resolve();
      return gz.read();
    });
    expect(await read).toBe("body");
    expect(() => reader!.read()).toThrow(Zlib.GzipFile.Error);
  });
});

describe("Zlib::GzipReader at a read boundary", () => {
  const stored = (): Uint8Array => {
    const io = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(io, 0);
    gz.write("a".repeat(2033));
    gz.finish();
    return io.string();
  };

  it("finds the footer in the read after a deflate stream ending on a 2048-byte boundary", () => {
    const bytes = stored();
    const gz = new Zlib.GzipReader(new StringIO(bytes));

    expect(bytes.length).toBe(2048 + 8);
    expect(gz.read()).toBe("a".repeat(2033));
    expect(gz.read(1)).toBeNull();
    gz.close();
  });

  it("raises NoFooter, not an unexpected end of file, when the boundary is the end of the io", () => {
    const gz = new Zlib.GzipReader(new StringIO(stored().slice(0, 2048)));

    expect(gz.read(5000)).toBe("a".repeat(2033));
    expect(() => gz.read(1)).toThrow(new Zlib.GzipFile.NoFooter("footer is not found"));
  });

  it("raises NoFooter as a Zlib::Error", () => {
    expect(new Zlib.GzipFile.NoFooter("x")).toBeInstanceOf(Zlib.Error);
  });
});

describe("Zlib::GzipFile#close and #finish", () => {
  it("answers the io from close, then nil, and refuses a second finish", () => {
    const io = new StringIO(new Uint8Array(0));
    const gz = new Zlib.GzipWriter(io);
    gz.finish();
    expect(() => gz.finish()).toThrow(new Zlib.GzipFile.Error("closed gzip stream"));

    const other = new StringIO(new Uint8Array(0));
    const gz2 = new Zlib.GzipWriter(other);
    expect(gz2.close()).toBe(other);
    expect(gz2.close()).toBeNull();
  });
});

describe("Zlib::Inflate.new(MAX_WBITS + 16)", () => {
  it("skips the extra, name, comment and header-crc fields, fed a byte at a time", () => {
    const gzip = new Zlib.Deflate(-1, Zlib.MAX_WBITS + 16).deflate("hello", Zlib.FINISH);
    const fields = [2, 0, 7, 7, ...Buffer.from("name\0comment\0")];
    const head = Uint8Array.from([...gzip.slice(0, 3), 0x1e, ...gzip.slice(4, 10), ...fields]);
    const crc = Zlib.crc32(head);
    const inflate = new Zlib.Inflate(Zlib.MAX_WBITS + 16);
    const out = [...head, crc & 0xff, (crc >> 8) & 0xff, ...gzip.slice(10)].flatMap((byte) => [
      ...(inflate.inflate(Uint8Array.of(byte)) ?? []),
    ]);
    expect(Buffer.from(out).toString()).toBe("hello");
    expect(inflate.isFinished()).toBe(true);
    expect(() =>
      new Zlib.Inflate(Zlib.MAX_WBITS + 16).inflate(Uint8Array.from([...head, 9, 9])),
    ).toThrow("header crc mismatch");
  });
});

const BINARY = Uint8Array.from({ length: 0x88 }, (_, i) => 0x78 + i);
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");

describe("Zlib.deflate", () => {
  it("deflates each byte from 0x80 up as one byte", () => {
    expect(hex(Zlib.deflate(BINARY))).toBe("789c01880077ff" + hex(BINARY) + "7655639d");
  });

  it("deflates a string's UTF-8 bytes", () => {
    expect(hex(Zlib.deflate("café".repeat(3)))).toBe("789c4b4e4c3bbc32194e00003b5507c3");
  });

  it("compresses at the level it is given", () => {
    expect(hex(Zlib.deflate("aaaaaaaaaa", Zlib.NO_COMPRESSION))).toBe(
      "7801010a00f5ff6161616161616161616114e103cb",
    );
  });
});

describe("Zlib.inflate", () => {
  it("inflates to the deflated bytes", () => {
    expect(hex(Zlib.inflate(Zlib.deflate(BINARY)))).toBe(hex(BINARY));
  });
});

describe("Zlib::Inflate#<<", () => {
  it("buffers each chunk's output for finish", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const zstream = new Zlib.Inflate();
    zstream.append(deflated.subarray(0, 5)).append(deflated.subarray(5));
    expect(new TextDecoder().decode(zstream.finish())).toBe("hello world");
  });

  it("leaves its output for the next inflate", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const zstream = new Zlib.Inflate();
    zstream.append(deflated.subarray(0, 8));
    expect(new TextDecoder().decode(zstream.inflate(deflated.subarray(8)))).toBe("hello world");
  });

  it("passes input after the end of the stream through to the output", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const xy = new TextEncoder().encode("XY");
    const joined = new Uint8Array(deflated.length + 2);
    joined.set(deflated);
    joined.set(xy, deflated.length);
    const z1 = new Zlib.Inflate();
    z1.append(joined);
    expect(new TextDecoder().decode(z1.finish())).toBe("hello worldXY");
    const z2 = new Zlib.Inflate();
    z2.append(deflated).append(xy);
    expect(new TextDecoder().decode(z2.finish())).toBe("hello worldXY");
  });

  it("raises BufError when nil ends a truncated stream", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const zstream = new Zlib.Inflate();
    zstream.append(deflated.subarray(0, 6));
    expect(() => zstream.append(null)).toThrow(Zlib.BufError);
  });

  it("inflate passes input after the end of the stream through", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const xy = new TextEncoder().encode("XY");
    const joined = new Uint8Array(deflated.length + 2);
    joined.set(deflated);
    joined.set(xy, deflated.length);
    const z1 = new Zlib.Inflate();
    expect(new TextDecoder().decode(z1.inflate(joined))).toBe("hello world");
    expect(new TextDecoder().decode(z1.finish())).toBe("XY");
    const z2 = new Zlib.Inflate();
    z2.append(joined);
    expect(z2.inflate(xy)).toEqual(new Uint8Array());
    expect(new TextDecoder().decode(z2.finish())).toBe("hello worldXYXY");
  });

  it("inflate after a stream that ended exactly at its input passes the input through", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const zstream = new Zlib.Inflate();
    zstream.append(deflated);
    expect(zstream.inflate(new TextEncoder().encode("XY"))).toEqual(new Uint8Array());
    expect(new TextDecoder().decode(zstream.finish())).toBe("hello worldXY");
  });

  it("raises BufError when nil ends a gzip stream with a cut trailer", () => {
    const gz = new Zlib.Deflate(-1, Zlib.MAX_WBITS + 16).deflate("hello world", Zlib.FINISH);
    const zstream = new Zlib.Inflate(31);
    zstream.append(gz.subarray(0, gz.length - 4));
    expect(() => zstream.append(null)).toThrow(Zlib.BufError);
  });

  it("finish raises BufError on a truncated stream", () => {
    const deflated = Zlib.Deflate.deflate("hello world");
    const zstream = new Zlib.Inflate();
    zstream.append(deflated.subarray(0, 6));
    expect(() => zstream.finish()).toThrow(Zlib.BufError);
  });
});
