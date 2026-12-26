import { ReadTimeoutError, RubyConnection } from "@blazetrails/redis-client";
import { describe, expect, it, vi } from "vitest";
import { RESP3 } from "../../lib/ruby-connection/resp3.js";

class IdleIO {
  waits = 0;

  constructor(private readonly expiries: number) {}

  readNonblock(): Uint8Array | "wait_readable" {
    return this.waits < this.expiries ? "wait_readable" : Buffer.from("+");
  }

  writeNonblock(string: Uint8Array): number {
    return string.length;
  }

  isEof(): boolean {
    return false;
  }

  isClosed(): boolean {
    return false;
  }

  close(): null {
    return null;
  }

  toIo(): this {
    return this;
  }

  async waitReadable(): Promise<null> {
    this.waits += 1;
    return null;
  }

  async waitWritable(): Promise<null> {
    return null;
  }
}

class ReplyIO extends IdleIO {
  constructor(private readonly chunks: Buffer[]) {
    super(0);
  }

  override readNonblock(): Uint8Array {
    return this.chunks.shift()!;
  }
}

describe("BufferedIO reading large replies", () => {
  it("reads each large reply into the buffer of the one before it", async () => {
    const replies = ["a", "b"].map((char) => char.repeat(100_000));
    const small = "c".repeat(10);
    const chunks = [...replies, small, replies[0]].flatMap((reply) => {
      const bytes = Buffer.from(`${reply}\r\n`);
      return [bytes.subarray(0, 4096), bytes.subarray(4096)].filter((chunk) => chunk.length > 0);
    });
    const io = new RubyConnection.BufferedIO(new ReplyIO(chunks), {
      readTimeout: 1,
      writeTimeout: 1,
    });
    const allocUnsafe = vi.spyOn(Buffer, "allocUnsafe");
    try {
      expect(await io.readChomp(100_000)).toBe(replies[0]);
      expect(await io.readChomp(100_000)).toBe(replies[1]);
      expect(allocUnsafe).toHaveBeenCalledTimes(1);
      expect(await io.readChomp(10)).toBe(small);
      expect(await io.readChomp(100_000)).toBe(replies[0]);
      expect(allocUnsafe).toHaveBeenCalledTimes(2);
    } finally {
      allocUnsafe.mockRestore();
    }
  });

  it.each([
    ["a segment of the body", 1_448],
    ["its header alone", "$100000\r\n".length],
  ])("reuses the buffer when the first chunk of a large reply is %s", async (_, split) => {
    const replies = ["a", "b"].map((char) => char.repeat(100_000));
    const chunks = replies.flatMap((reply) => {
      const bytes = Buffer.from(`$100000\r\n${reply}\r\n`);
      return [bytes.subarray(0, split), bytes.subarray(split, 50_000), bytes.subarray(50_000)];
    });
    chunks.push(Buffer.from("+OK\r\n"));
    const io = new RubyConnection.BufferedIO(new ReplyIO(chunks), {
      readTimeout: 1,
      writeTimeout: 1,
    });
    const allocUnsafe = vi.spyOn(Buffer, "allocUnsafe");
    try {
      for (const reply of replies) {
        expect(await io.getbyte()).toBe("$".charCodeAt(0));
        expect(await io.readChomp(Number(await io.getsInteger()))).toBe(reply);
      }
      expect(allocUnsafe).toHaveBeenCalledTimes(1);
      expect(await io.getsChomp()).toBe("+OK");
      expect((io as unknown as { _grown: Buffer | null })._grown).toBeNull();
    } finally {
      allocUnsafe.mockRestore();
    }
  });

  it.each([
    ["whole", ["$2\r\nhi\r\n"]],
    ["in two chunks", ["$2\r\n", "hi\r\n"]],
    ["cut inside its body", ["$2\r\nh", "i\r\n"]],
  ])("drops the buffer of a large reply once a small one arrives %s", async (_, small) => {
    const large = Buffer.from(`$100000\r\n${"a".repeat(100_000)}\r\n`);
    const chunks = [large.subarray(0, 4096), large.subarray(4096)];
    chunks.push(...small.map((chunk) => Buffer.from(chunk)));
    const io = new RubyConnection.BufferedIO(new ReplyIO(chunks), {
      readTimeout: 1,
      writeTimeout: 1,
    });
    const held = () => (io as unknown as { _grown: Buffer | null })._grown?.length ?? 0;
    const read = async () => {
      await io.getbyte();
      return await io.readChomp(Number(await io.getsInteger()));
    };
    expect((await read()).length).toBe(100_000);
    expect(held()).toBeGreaterThanOrEqual(100_000);
    expect(await read()).toBe("hi");
    expect(held()).toBeLessThan(100);
  });

  const body = (char: string) => [char.repeat(50_000), `${char.repeat(50_000)}\r\n`];

  it.each([
    [
      "its header and that of a large element",
      ["*2\r\n$100000\r\n", ...body("b"), "$100000\r\n"],
      "b".repeat(100_000),
    ],
    [
      "its header alone",
      ["*2\r\n", "$100000\r\n", ...body("b"), "$100000\r\n"],
      "b".repeat(100_000),
    ],
    ["a small element and the header of a large one", ["*2\r\n$2\r\nhi\r\n$100000\r\n"], "hi"],
  ])("reuses the buffer when the first chunk of an array is %s", async (_, head, first) => {
    const large = "a".repeat(100_000);
    const chunks = ["$100000\r\n", ...body("a"), ...head, ...body("a")];
    const io = new RubyConnection.BufferedIO(new ReplyIO(chunks.map((c) => Buffer.from(c))), {
      readTimeout: 1,
      writeTimeout: 1,
    });
    const held = () => (io as unknown as { _grown: Buffer | null })._grown;
    expect(await RESP3.load(io)).toBe(large);
    const grown = held();
    expect(grown).not.toBeNull();
    expect(await RESP3.load(io)).toEqual([first, large]);
    expect(held()).toBe(grown);
  });

  it("drops the buffer of a large reply once smaller ones follow", async () => {
    const replies = [100_000, 8_000, 8_000, 10].map((size) => "a".repeat(size));
    const chunks = replies.flatMap((reply) => {
      const bytes = Buffer.from(`${reply}\r\n`);
      return [bytes.subarray(0, 4096), bytes.subarray(4096)].filter((chunk) => chunk.length > 0);
    });
    const io = new RubyConnection.BufferedIO(new ReplyIO(chunks), {
      readTimeout: 1,
      writeTimeout: 1,
    });
    const held = () => (io as unknown as { _grown: Buffer | null })._grown?.length ?? 0;
    const sizes = [];
    for (const reply of replies) {
      expect(await io.readChomp(reply.length)).toBe(reply);
      sizes.push(held());
    }
    expect(sizes[0]).toBeGreaterThanOrEqual(100_000);
    expect(sizes[1]).toBeLessThan(20_000);
    expect(sizes[2]).toBeLessThan(20_000);
    expect(sizes[3]).toBe(0);
  });
});

describe("BufferedIO on an idle socket", () => {
  it("loops in one fill_buffer call while a blocking read outlasts its read timeout", async () => {
    const io = new RubyConnection.BufferedIO(new IdleIO(50), { readTimeout: 1, writeTimeout: 1 });
    const fillBuffer = vi.spyOn(io as unknown as { fillBuffer(): unknown }, "fillBuffer");

    expect(await io.withTimeout(0, () => io.getbyte())).toBe(43);
    expect(fillBuffer).toHaveBeenCalledTimes(1);
  });

  it("renders a whole read timeout as the Float it is", async () => {
    const io = new RubyConnection.BufferedIO(new IdleIO(50), { readTimeout: 1, writeTimeout: 1 });

    const read = Promise.resolve(io.getbyte());
    await expect(read).rejects.toThrow(ReadTimeoutError);
    await expect(read).rejects.toThrow("Waited 1.0 seconds");
  });
});
