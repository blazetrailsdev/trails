import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IO } from "../lib/io.js";
import "../lib/net/http.js";
import { Net } from "../lib/net/protocol.js";
import { TCPSocket } from "../lib/socket.js";
import { Thread } from "../lib/thread.js";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("a thread blocked on IO", () => {
  let server: Server;
  let port: number;
  let peer: Promise<Socket>;
  const sockets = new Set<Socket>();

  beforeEach(async () => {
    peer = new Promise((resolve) => {
      server = createServer((socket) => {
        socket.on("error", () => {});
        sockets.add(socket);
        resolve(socket);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  });

  async function interrupt(block: () => Promise<unknown>): Promise<string[]> {
    const log: string[] = [];
    for (const kill of [false, true]) {
      const thread = new Thread(async () => {
        try {
          await block();
          log.push("returned");
        } finally {
          log.push("ensure");
        }
      });
      thread.reportOnException = false;
      await wait(30);
      if (kill) thread.kill();
      else thread.raise("stop");
      await Promise.resolve(thread.join()).catch((e: Error) => log.push(e.message));
    }
    return log;
  }
  const interrupted = ["ensure", "stop", "ensure"];

  it("is interrupted in a socket read, which leaves the next read its data", async () => {
    const host = connect(port, "127.0.0.1");
    const socket = new TCPSocket(host);
    expect(await interrupt(() => socket.readBlocking(5))).toEqual(interrupted);
    (await peer).write("hello");
    expect(new TextDecoder().decode((await socket.readBlocking(5)) as Uint8Array)).toBe("hello");
    socket.close();
  });

  it("is interrupted in a client socket's wait_readable, which leaves no listener", async () => {
    const socket = await TCPSocket.open("127.0.0.1", port);
    const host = (socket as unknown as { io: Socket }).io;
    const listeners = () => host.eventNames().map((name) => host.listenerCount(name));
    const before = listeners();
    expect(await interrupt(() => socket.waitReadable(null))).toEqual(interrupted);
    expect(listeners()).toEqual(before);
    socket.close();
  });

  it("is interrupted in a pipe read, which leaves the next read its data", async () => {
    const [reader, writer] = IO.pipe();
    expect(await interrupt(() => reader.getsAsync())).toEqual(interrupted);
    expect(await interrupt(() => reader.readAsync(3))).toEqual(interrupted);
    expect(await interrupt(() => reader.waitReadable())).toEqual(interrupted);
    writer.write("line\n");
    expect(await reader.getsAsync()).toBe("line\n");
  });

  it("is interrupted in a wait for a Net::HTTP response", async () => {
    const http = () => new Net.HTTP("127.0.0.1", port).get("/");
    expect(await interrupt(http)).toEqual(interrupted);
  });
});
