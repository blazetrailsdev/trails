import { createServer, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "../../lib/client.js";
import { NetworkError, ValueOverMaxSize } from "../../lib/dalli.js";
import "../helper.js";

const INCREMENT = 0x05;

let server: Server | null = null;

async function fakeMemcached(onRequest: (socket: Socket, opcode: number, header: Buffer) => void) {
  const stats = { connections: 0, opcodes: [] as number[] };
  server = createServer((socket) => {
    stats.connections++;
    socket.on("data", (data: Buffer) => {
      for (let at = 0; at + 24 <= data.length; ) {
        const opcode = data[at + 1];
        stats.opcodes.push(opcode);
        onRequest(socket, opcode, data.subarray(at, at + 24));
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
    await dc.close();
  });

  it("fails a request on a connection the server closed while it was idle", async () => {
    let gets = 0;
    const { address, stats } = await fakeMemcached((socket, opcode, header) => {
      gets++;
      if (gets > 1) {
        socket.end();
        return;
      }
      const reply = Buffer.alloc(24);
      reply[0] = 0x81;
      reply[1] = opcode;
      reply.writeUInt16BE(0x0001, 6);
      header.copy(reply, 12, 12, 16);
      socket.write(reply);
      setTimeout(() => socket.end(), 20);
    });
    const dc = new Client([address], { socketFailureDelay: 0 });

    expect(await dc.get("a")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 60));

    await expect(dc.get("a")).rejects.toThrow(NetworkError);
    expect(stats.connections).toBe(3);
    await dc.close();
  });

  it("reconnects without counting a failure when the server closed the idle connection", async () => {
    let requests = 0;
    const { address, stats } = await fakeMemcached((socket, opcode, header) => {
      requests++;
      const reply = Buffer.alloc(24);
      reply[0] = 0x81;
      reply[1] = opcode;
      reply.writeUInt16BE(0x0001, 6);
      header.copy(reply, 12, 12, 16);
      socket.write(reply);
      if (requests === 1) setTimeout(() => socket.end(), 20);
    });
    const dc = new Client([address], { socketFailureDelay: 0, socketMaxFailures: 1 });

    expect(await dc.get("a")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(await dc.get("a")).toBeNull();
    expect(await dc.get("b")).toBeNull();
    expect(stats.connections).toBe(2);
    await dc.close();
  });

  it("keeps the connection after a value fails to marshal", async () => {
    const { address, stats } = await fakeMemcached((socket, opcode, header) => {
      const reply = Buffer.alloc(24);
      reply[0] = 0x81;
      reply[1] = opcode;
      reply.writeUInt16BE(0x0001, 6);
      header.copy(reply, 12, 12, 16);
      socket.write(reply);
    });
    const dc = new Client([address], { socketFailureDelay: 0 });

    expect(await dc.get("a")).toBeNull();
    await expect(dc.set("b", "x".repeat(2 * 1024 * 1024), 0, { raw: true })).rejects.toThrow(
      ValueOverMaxSize,
    );
    expect(await dc.get("a")).toBeNull();
    expect(stats.connections).toBe(1);
    await dc.close();
  });

  it("does not send an incr again when a concurrent request shares its connection", async () => {
    const { address, stats } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    const results = await Promise.allSettled([dc.incr("counter", 1), dc.get("a")]);

    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(stats.opcodes.filter((op) => op === INCREMENT)).toHaveLength(1);
    await dc.close();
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
    await dc.close();
  });
});
