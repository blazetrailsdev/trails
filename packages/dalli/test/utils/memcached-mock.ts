import { once } from "node:events";
import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import memjs from "memjs";
import { onTestFinished } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export const OP = {
  GET: 0x00,
  SET: 0x01,
  ADD: 0x02,
  FLUSH: 0x08,
  REPLACE: 0x03,
  DELETE: 0x04,
  INCREMENT: 0x05,
  DECREMENT: 0x06,
  NOOP: 0x0a,
  VERSION: 0x0b,
  GETKQ: 0x0d,
  APPEND: 0x0e,
  PREPEND: 0x0f,
  STAT: 0x10,
  SETQ: 0x11,
  DELETEQ: 0x14,
};

export interface MockRequest {
  opcode: number;
  opaque: number;
  key: string;
  extras: Buffer;
  value: Buffer;
}

export function buildReply(
  { opcode, opaque }: Pick<MockRequest, "opcode" | "opaque">,
  status = 0,
  value: string | Buffer = "",
  key = "",
  extras: Buffer = Buffer.alloc(0),
): Buffer {
  const reply = memjs.Utils.makeRequestBuffer(opcode, key, extras, value, opaque);
  reply[0] = 0x81;
  reply.writeUInt16BE(status, 6);
  reply.writeBigUInt64BE(1n, 16);
  return reply;
}

export const rawHit = (request: MockRequest, value: string) =>
  buildReply(request, 0, value, request.key, Buffer.alloc(4));
export const miss = (request: MockRequest) => buildReply(request, 0x0001);
export const versionReply = (request: MockRequest) => buildReply(request, 0, "1.6.45");

export function parseRequest(data: Buffer): [MockRequest, Buffer] | null {
  if (data.length < 24 || data.length < 24 + data.readUInt32BE(8)) return null;
  const keyAt = 24 + data[4];
  const request = {
    opcode: data[1],
    opaque: data.readUInt32BE(12),
    key: data.subarray(keyAt, keyAt + data.readUInt16BE(2)).toString(),
    extras: data.subarray(24, keyAt),
    value: data.subarray(keyAt + data.readUInt16BE(2), 24 + data.readUInt32BE(8)),
  };
  return [request, data.subarray(24 + data.readUInt32BE(8))];
}

export async function gets(socket: Socket): Promise<MockRequest> {
  const [data] = (await once(socket, "data")) as [Buffer];
  return parseRequest(data)![0];
}

export async function storeUndeserializable(port: number, key: string): Promise<string> {
  const sock = connect(port, "127.0.0.1");
  sock.write(`set ${key} 1 0 7\r\ngarbage\r\n`);
  const reply = String((await once(sock, "data"))[0]);
  sock.destroy();
  if (reply !== "STORED\r\n") throw new RuntimeError("garbage value not stored");
  return reply;
}

async function listen(server: Server): Promise<number> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

async function shutdown(server: Server, sockets: Socket[]): Promise<void> {
  for (const socket of sockets) socket.destroy();
  await new Promise((resolve) => server.close(resolve));
}

export async function memcachedMock(
  prc: (sock: Socket) => unknown,
  block: (port: number) => Promise<void>,
): Promise<void> {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    socket.on("error", () => {});
    sockets.push(socket);
  });
  const port = await listen(server);
  const finished = new AbortController();
  const session = async () => {
    const [socket] = (await once(server, "connection", { signal: finished.signal })) as [Socket];
    await prc(socket);
    await shutdown(server, sockets);
  };
  const [, result] = await Promise.allSettled([
    session(),
    block(port).finally(() => finished.abort()),
  ]);
  await shutdown(server, sockets);
  if (result.status === "rejected") throw result.reason;
}

export async function fakeMemcached(
  onRequest: (socket: Socket, request: MockRequest) => unknown,
  { answerVersion = true, stopReading = false } = {},
): Promise<{ address: string; stats: { connections: number; opcodes: number[] } }> {
  const stats = { connections: 0, opcodes: [] as number[] };
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    stats.connections++;
    sockets.push(socket);
    socket.on("error", () => {});
    let buffer = Buffer.alloc(0);
    socket.on("data", (data: Buffer) => {
      buffer = Buffer.concat([buffer, data]);
      for (let parsed; (parsed = parseRequest(buffer)) !== null;) {
        buffer = Buffer.from(parsed[1]);
        const [request] = parsed;
        if (request.opcode === OP.VERSION) {
          if (answerVersion) socket.write(versionReply(request));
          if (stopReading) socket.pause();
          continue;
        }
        stats.opcodes.push(request.opcode);
        onRequest(socket, request);
      }
    });
  });
  const port = await listen(server);
  onTestFinished(() => shutdown(server, sockets));
  return { address: `127.0.0.1:${port}`, stats };
}
