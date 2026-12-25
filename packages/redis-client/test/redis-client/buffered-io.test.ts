import { DeadlineExceededError, RedisClient, RubyConnection } from "@blazetrails/redis-client";
import { UNIXSocket } from "@blazetrails/ruby-compat/socket";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

class EarlyWakeupIO {
  constructor(private readonly io: UNIXSocket) {}

  readNonblock(...args: Parameters<UNIXSocket["readNonblock"]>) {
    return this.io.readNonblock(...args);
  }

  writeNonblock(...args: Parameters<UNIXSocket["writeNonblock"]>) {
    return this.io.writeNonblock(...args);
  }

  isEof(): boolean {
    return this.io.isEof();
  }

  isClosed(): boolean {
    return this.io.isClosed();
  }

  close(): null {
    return this.io.close();
  }

  waitWritable(timeout: number | null) {
    return this.io.waitWritable(timeout);
  }

  toIo(): this {
    return this;
  }

  async waitReadable(_timeout: number | null): Promise<null> {
    return null;
  }
}

describe("RedisClient", () => {
  describe("BufferedIOTest", () => {
    it("early wakeup before the deadline waits again", async () => {
      const dir = await mkdtemp(join(tmpdir(), "rc-"));
      let writer: Socket | undefined;
      const server = createServer((socket) => (writer = socket));
      await new Promise<void>((resolve) => server.listen(join(dir, "s"), resolve));
      const reader = await UNIXSocket.new(join(dir, "s"));
      try {
        const io = new RubyConnection.BufferedIO(new EarlyWakeupIO(reader), {
          readTimeout: 5,
          writeTimeout: 5,
        });
        await expect((async () => io.getbyte(RedisClient.now() + 0.05))()).rejects.toThrow(
          DeadlineExceededError,
        );
      } finally {
        reader.close();
        writer?.destroy();
        server.close();
        await rm(dir, { recursive: true });
      }
    });
  });
});
