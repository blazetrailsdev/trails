import { createServer, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "../../lib/client.js";
import { NetworkError } from "../../lib/dalli.js";
import "../helper.js";

const INCREMENT = 0x05;

let server: Server | null = null;

async function fakeMemcached(onRequest: (socket: Socket, opcode: number) => void) {
  const stats = { connections: 0, opcodes: [] as number[] };
  server = createServer((socket) => {
    stats.connections++;
    socket.on("data", (data: Buffer) => {
      for (let at = 0; at + 24 <= data.length; ) {
        const opcode = data[at + 1];
        stats.opcodes.push(opcode);
        onRequest(socket, opcode);
        at += 24 + data.readUInt32BE(at + 8);
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  return { address: `127.0.0.1:${port}`, stats };
}

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
  server = null;
});

describe("Dalli::Protocol::Base", () => {
  it("fails a request whose connection the server closes, rather than waiting on it", async () => {
    const { address } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    await expect(dc.get("a")).rejects.toThrow(NetworkError);
    dc.close();
  });

  it("does not send an incr again when a concurrent request shares its connection", async () => {
    const { address, stats } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    const results = await Promise.allSettled([dc.incr("counter", 1), dc.get("a")]);

    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(stats.opcodes.filter((op) => op === INCREMENT)).toHaveLength(1);
    dc.close();
  });

  it("opens one connection for concurrent first requests", async () => {
    const { address, stats } = await fakeMemcached(() => {});
    const dc = new Client([address], {
      socketTimeout: 0.2,
      socketFailureDelay: 0,
      socketMaxFailures: 1,
    });

    await Promise.allSettled([dc.get("a"), dc.get("b"), dc.get("c")]);

    expect(stats.connections).toBe(1);
    dc.close();
  });
});
