import { once } from "node:events";
import { createServer, type Server, type Socket } from "node:net";
import { Client } from "../../lib/client.js";
import { OP, type MockRequest, buildReply, miss, parseRequest } from "./memcached-mock.js";

const running = new Map<number, { server: Server; sockets: Set<Socket> }>();

type Item = { value: Buffer; extras: Buffer };

function store(items: Map<string, Item>, request: MockRequest): Buffer {
  const { key } = request;
  const item = items.get(key);
  switch (request.opcode) {
    case OP.VERSION:
      return buildReply(request, 0, "1.6.45");
    case OP.GET:
      return item ? buildReply(request, 0, item.value, "", item.extras) : miss(request);
    case OP.GETKQ:
      return item ? buildReply(request, 0, item.value, key, item.extras) : Buffer.alloc(0);
    case OP.ADD:
    case OP.SET:
    case OP.SETQ:
      if (item && request.opcode === OP.ADD) return buildReply(request, 0x02);
      items.set(key, { value: request.value, extras: request.extras.subarray(0, 4) });
      return request.opcode === OP.SETQ ? Buffer.alloc(0) : buildReply(request);
    case OP.DELETEQ:
      return items.delete(key) ? Buffer.alloc(0) : miss(request);
    case OP.APPEND:
      if (!item) return buildReply(request, 0x05);
      item.value = Buffer.concat([item.value, request.value]);
      return buildReply(request);
    case OP.INCREMENT: {
      if (!item) return miss(request);
      const count = BigInt(item.value.toString()) + request.extras.readBigUInt64BE(0);
      item.value = Buffer.from(String(count));
      const reply = Buffer.alloc(8);
      reply.writeBigUInt64BE(count);
      return buildReply(request, 0, reply);
    }
    case OP.FLUSH:
      items.clear();
      return buildReply(request);
    case OP.STAT:
      return Buffer.concat([
        buildReply(request, 0, String(items.size), "curr_items"),
        buildReply(request),
      ]);
    case OP.NOOP:
      return buildReply(request);
    default:
      return buildReply(request, 0x81, "Unknown command");
  }
}

export async function start(port: number, idleTimeout = 0): Promise<void> {
  const items = new Map<string, Item>();
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    socket.setTimeout(idleTimeout * 1000, () => socket.destroy());
    let buffer: Buffer = Buffer.alloc(0);
    socket.on("data", (data: Buffer) => {
      buffer = Buffer.concat([buffer, data]);
      for (let parsed; (parsed = parseRequest(buffer)) !== null;) {
        buffer = parsed[1];
        socket.write(store(items, parsed[0]));
      }
    });
  });
  await once(server.listen(port), "listening");
  running.set(port, { server, sockets });
}

export async function memcachedKill(port: number): Promise<void> {
  const memcached = running.get(port);
  if (!memcached) return;
  running.delete(port);
  const closed = once(memcached.server, "close");
  memcached.server.close();
  for (const socket of memcached.sockets) socket.destroy();
  await closed;
}

export async function memcached(
  port: number,
  block: (dc: Client, port: number) => Promise<void>,
  idleTimeout = 0,
): Promise<void> {
  await start(port, idleTimeout);
  const dc = new Client([`localhost:${port}`, `127.0.0.1:${port}`]);
  try {
    await block(dc, port);
  } finally {
    await dc.close();
    await memcachedKill(port);
  }
}
