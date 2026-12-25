import { ReadTimeoutError, RubyConnection } from "@blazetrails/redis-client";
import { describe, expect, it, vi } from "vitest";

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
