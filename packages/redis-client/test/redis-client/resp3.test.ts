import { CommandError, RESP3, RubyConnection } from "@blazetrails/redis-client";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { assertRaises } from "../support/client-test-helper.js";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { describe, expect, it } from "vitest";

class RESP3StringIO extends StringIO<Uint8Array> {
  constructor(payload: string) {
    super(b(payload));
  }

  readNonblock(maxlen: number): Uint8Array | null {
    return this.read(maxlen);
  }

  toIo(): this {
    return this;
  }
}

function chunked(size: number): typeof RESP3StringIO {
  return class extends RESP3StringIO {
    override readNonblock(maxlen: number): Uint8Array | null {
      return super.readNonblock(Math.min(maxlen, size));
    }
  };
}

const ChunkedStringIO = chunked(1024);

type CommandBuffer = ReturnType<typeof RESP3.dump>;

const joined = (buffer: CommandBuffer): Uint8Array =>
  new Uint8Array(Buffer.concat(buffer.map((chunk) => b(chunk))));

describe("RedisClient", () => {
  describe("RESP3Test", () => {
    const UNSET = Symbol("unset");

    async function assertParses(
      expected: unknown,
      payload: string,
      { ioClass = RESP3StringIO }: { ioClass?: typeof RESP3StringIO } = {},
      block: ((actual: unknown) => void) | typeof UNSET = UNSET,
    ): Promise<void> {
      const rawIo = new ioClass(payload);
      const io = new RubyConnection.BufferedIO(rawIo as never, { readTimeout: 1, writeTimeout: 1 });
      const actual = await RESP3.load(io);
      if (block !== UNSET) block(actual);
      else expect(actual).toEqual(expected);

      expect(io.isEof()).toBeTruthy();
    }

    function assertDumps(payload: unknown[], expected: string): void {
      const buffer = RESP3.dump(payload);
      expect(joined(buffer)).toEqual(b(expected));
    }

    it("dump mixed encoding", () => {
      const binary = strNew(new Uint8Array([0xc6, 0x62, 0x49, 0x4a]));
      assertDumps(["SET", "fée", binary], `*3\r\n$3\r\nSET\r\n$4\r\nfée\r\n$4\r\n${binary}\r\n`);
    });

    it("dump string", () => {
      assertDumps(["Hello World!"], "*1\r\n$12\r\nHello World!\r\n");
      assertDumps(["Hello\r\nWorld!"], "*1\r\n$13\r\nHello\r\nWorld!\r\n");
    });

    it("dump integer", () => {
      assertDumps([42], "*1\r\n$2\r\n42\r\n");
    });

    it("dump true", () => {
      expect(() => RESP3.dump([true])).toThrow(TypeError);
    });

    it("dump false", () => {
      expect(() => RESP3.dump([false])).toThrow(TypeError);
    });

    it("dump nil", () => {
      expect(() => RESP3.dump([null])).toThrow(TypeError);
    });

    it("dump big integer", () => {
      assertDumps([1_000_000_000_000_000_000_000n], "*1\r\n$22\r\n1000000000000000000000\r\n");
    });

    it("dump float", () => {
      assertDumps([42.42], "*1\r\n$5\r\n42.42\r\n");
    });

    it("dump array", () => {
      assertDumps(["PRINT", [1, 2, 3]], "*4\r\n$5\r\nPRINT\r\n$1\r\n1\r\n$1\r\n2\r\n$1\r\n3\r\n");
    });

    it("dump hash", () => {
      assertDumps(
        ["PRINT", { first: 1, second: 2 }],
        "*5\r\n$5\r\nPRINT\r\n$5\r\nfirst\r\n$1\r\n1\r\n$6\r\nsecond\r\n$1\r\n2\r\n",
      );
    });

    // PERMANENT-SKIP: docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)" — a JS string has no subclass.
    it.skip("dump subclasses", () => {});

    it("dump empty and large headers", () => {
      assertDumps([], "*0\r\n");
      assertDumps([""], "*1\r\n$0\r\n\r\n");

      const str127 = "a".repeat(127);
      assertDumps([str127], `*1\r\n$127\r\n${str127}\r\n`);

      const str128 = "a".repeat(128);
      assertDumps([str128], `*1\r\n$128\r\n${str128}\r\n`);

      const many = Array(128).fill("x") as string[];
      assertDumps(many, `*128\r\n${"$1\r\nx\r\n".repeat(128)}`);
    });

    it("dump append buffer with fallback", () => {
      const buffer = RESP3.dump(["GET", "a"]);
      RESP3.dump(["PRINT", [1, 2]], buffer);
      RESP3.dump(["HSET", "k", { fée: 1 }], buffer);

      const expected =
        "*2\r\n$3\r\nGET\r\n$1\r\na\r\n" +
        "*3\r\n$5\r\nPRINT\r\n$1\r\n1\r\n$1\r\n2\r\n" +
        "*4\r\n$4\r\nHSET\r\n$1\r\nk\r\n$4\r\nfée\r\n$1\r\n1\r\n";
      expect(joined(buffer)).toEqual(b(expected));
      expect(joined(buffer).constructor).toEqual(Uint8Array);
    });

    it("dump utf8 buffer rollback", () => {
      const buffer: CommandBuffer = ["fée"];
      RESP3.dump(["PRINT", { a: 1 }], buffer);
      expect(joined(buffer)).toEqual(b("fée*3\r\n$5\r\nPRINT\r\n$1\r\na\r\n$1\r\n1\r\n"));
    });

    it("dump to ary", () => {
      class Custom {
        constructor(readonly items: unknown[]) {}

        toAry(): unknown[] {
          return this.items;
        }
      }
      assertDumps(
        ["PRINT", new Custom([1, "fée"])],
        "*3\r\n$5\r\nPRINT\r\n$1\r\n1\r\n$4\r\nfée\r\n",
      );
    });

    it("load blob string", async () => {
      await assertParses("Hello World!", "$12\r\nHello World!\r\n");
    });

    it("load simple string", async () => {
      await assertParses("Hello World!", "+Hello World!\r\n");
    });

    it("load error", async () => {
      await assertParses(CommandError.parse("SOMEERROR"), "-SOMEERROR\r\n");
    });

    it("load integer", async () => {
      await assertParses(0, ":0\r\n");
      await assertParses(0, ":-0\r\n");
      await assertParses(42, ":42\r\n");
      await assertParses(-42, ":-42\r\n");
      await assertParses(10, ":010\r\n");
      await assertParses(9_223_372_036_854_775_807n, ":9223372036854775807\r\n");
      await assertParses(-9_223_372_036_854_775_808n, ":-9223372036854775808\r\n");
      await assertParses(
        3_492_890_328_409_238_509_324_850_943_850_943_825_024_385n,
        "(3492890328409238509324850943850943825024385\r\n",
      );
    });

    it("load integer chunked boundaries", async () => {
      const oneByteIo = chunked(1);
      const twoByteIo = chunked(2);
      const fourByteIo = chunked(4);

      await assertParses(42, ":42\r\n", { ioClass: oneByteIo });
      await assertParses(-42, ":-42\r\n", { ioClass: oneByteIo });
      await assertParses(9_223_372_036_854_775_807n, ":9223372036854775807\r\n", {
        ioClass: oneByteIo,
      });
      await assertParses(-42, ":-42\r\n", { ioClass: twoByteIo });
      await assertParses([42, 43], "*2\r\n:42\r\n:43\r\n", { ioClass: fourByteIo });
    });

    it("load double", async () => {
      await assertParses(42.42, ",42.42\r\n");
      await assertParses(-42.42, ",-42.42\r\n");
      await assertParses(Infinity, ",inf\r\n");
      await assertParses(-Infinity, ",-inf\r\n");
      await assertParses(null, ",nan\r\n", {}, (actual) => {
        expect(Number.isNaN(actual)).toBeTruthy();
      });
    });

    it("load null", async () => {
      await assertParses(null, "_\r\n");
    });

    it("load boolean", async () => {
      await assertParses(true, "#t\r\n");
      await assertParses(false, "#f\r\n");
    });

    it("load array", async () => {
      await assertParses([1, 2, 3], "*3\r\n:1\r\n:2\r\n:3\r\n");
    });

    it("load multibyte chars", async () => {
      await assertParses(["€™€™", 2], "*2\r\n$12\r\n€™€™\r\n:2\r\n");
    });

    it("load set", async () => {
      await assertParses(
        ["orange", "apple", true, 100, 999],
        "~5\r\n+orange\r\n+apple\r\n#t\r\n:100\r\n:999\r\n",
      );
    });

    it("load map", async () => {
      await assertParses({ first: 1, second: 2 }, "%2\r\n+first\r\n:1\r\n+second\r\n:2\r\n");
    });

    it("load missing type byte", async () => {
      const io = { getbyte: (_deadline: number | null) => null };
      const error = await assertRaises([RESP3.Error], {}, () =>
        (async () => RESP3.load(io as never))(),
      );
      expect(error.message).toContain("end of stream");
    });

    it("load large map", async () => {
      const entries = 100_000;
      let payload = `%${entries}\r\n`;
      for (let i = 0; i < entries; i++) payload += `+${i}\r\n:${i}\r\n`;
      const expected = Object.fromEntries(
        Array.from({ length: entries }, (_, i) => [String(i), i]),
      );
      await assertParses(expected, payload);
    });

    it("load blob string across multiple reads", async () => {
      const value = Array.from({ length: 4_000 }, (_, i) => `${i},`).join("");
      await assertParses(value, `$${b(value).length}\r\n${value}\r\n`, {
        ioClass: ChunkedStringIO,
      });
    });

    it("load verbatim string", async () => {
      await assertParses("Some string", "=15\r\ntxt:Some string\r\n");
    });
  });
});
