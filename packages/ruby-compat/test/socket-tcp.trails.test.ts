import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket as NetSocket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { Errno } from "../lib/errno.js";
import { IOError } from "../lib/io-error.js";
import { NotImplementedError } from "../lib/not-implemented-error.js";
import {
  Addrinfo,
  type BasicSocket,
  Socket,
  SocketError,
  TCPServer,
  UNIXSocket,
} from "../lib/socket.js";
import { TypeError } from "../lib/type-error.js";

const servers: Server[] = [];
const sockets: { close?(): unknown; destroy?(): unknown }[] = [];

async function listen(at: number | string, onSocket: (socket: NetSocket) => void): Promise<Server> {
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on("error", () => null);
    onSocket(socket);
  });
  servers.push(server);
  await new Promise<void>((resolve) =>
    typeof at === "string" ? server.listen(at, resolve) : server.listen(at, "127.0.0.1", resolve),
  );
  return server;
}

const port = (server: Server): number => (server.address() as AddressInfo).port;

afterEach(async () => {
  for (const socket of sockets.splice(0)) (socket.close ?? socket.destroy)?.call(socket);
  await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
});

async function echoes(sock: BasicSocket): Promise<void> {
  sockets.push(sock);
  expect(await sock.waitReadable(0.02)).toBeNull();
  sock.write("ping");
  expect(await sock.waitReadable(1)).toBe(sock);
  expect(sock.readNonblock(16)).toEqual(new Uint8Array([112, 105, 110, 103]));
}

describe("Socket.tcp", () => {
  it("connects, and waits for data no longer than its timeout", async () => {
    const server = await listen(0, (s) => s.pipe(s));
    const sock = await Socket.tcp("127.0.0.1", port(server), null, null, { connectTimeout: 1 });
    await echoes(sock);
    expect(sock.peeraddr()).toEqual(["AF_INET", port(server), "127.0.0.1", "127.0.0.1"]);
    const waiting = sock.waitReadable(1);
    sock.close();
    await expect(waiting).rejects.toThrow(IOError);
  });

  it("sees data that arrived while the event loop was blocked past the timeout", async () => {
    let peer!: NetSocket;
    const server = await listen(0, (s) => void (peer = s));
    const sock = await Socket.tcp("127.0.0.1", port(server), null, null, { connectTimeout: 1 });
    sockets.push(sock);
    await expect.poll(() => peer).toBeDefined();
    const waiting = sock.waitReadable(0.05);
    setImmediate(() => {
      peer.write("ping");
      const until = performance.now() + 100;
      while (performance.now() < until);
    });
    expect(await waiting).toBe(sock);
  });

  it("raises Errno::ECONNREFUSED naming the address", async () => {
    const server = await listen(0, () => null);
    const closed = port(server);
    await new Promise((resolve) => servers.pop()!.close(resolve));
    const error = await Socket.tcp("127.0.0.1", closed).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Errno.ECONNREFUSED);
    expect((error as Error).message).toBe(
      `Connection refused - connect(2) for 127.0.0.1:${closed}`,
    );
  });

  it("raises Errno::ETIMEDOUT once connect_timeout passes", async () => {
    const connect = Addrinfo.getaddrinfo;
    Addrinfo.getaddrinfo = async () => [new Addrinfo("10.255.255.1", 80)];
    try {
      const error = await Socket.tcp("h", 80, null, null, { connectTimeout: 0.05 }).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(Errno.ETIMEDOUT);
      expect((error as Error).message).toBe("Connection timed out - user specified timeout");
    } finally {
      Addrinfo.getaddrinfo = connect;
    }
  });
});

describe("TCPServer", () => {
  it("new binds a free port for port 0, and close releases it", async () => {
    const server = await TCPServer.new("127.0.0.1", 0);
    const [family, port, , address] = server.addr();
    expect([family, address]).toEqual(["AF_INET", "127.0.0.1"]);
    sockets.push(await Socket.tcp("127.0.0.1", port));
    await expect(TCPServer.new("127.0.0.1", port)).rejects.toMatchObject({
      code: "EADDRINUSE",
    });
    server.close();
  });
});

describe("UNIXSocket", () => {
  const path = (name: string): string => join(mkdtempSync(join(tmpdir(), "rc-sock-")), name);

  it("connects to a path", async () => {
    const at = path("s.sock");
    await listen(at, (s) => s.pipe(s));
    await echoes(await UNIXSocket.new(at));
  });

  it("raises Errno::ENOENT for no socket and Errno::ECONNREFUSED for a dead one", async () => {
    const at = path("s.sock");
    const missing = await UNIXSocket.new(at).catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(Errno.ENOENT);
    expect((missing as Error).message).toBe(`No such file or directory - connect(2) for ${at}`);
    const bind = `require("node:net").createServer().listen(${JSON.stringify(at)}, () => process.kill(process.pid, "SIGKILL"))`;
    spawnSync(process.execPath, ["-e", bind], { stdio: "ignore" });
    await expect(UNIXSocket.new(at)).rejects.toBeInstanceOf(Errno.ECONNREFUSED);
  });

  it("raises ArgumentError for a path longer than sun_path", async () => {
    await expect(UNIXSocket.new("/" + "x".repeat(108))).rejects.toThrow(ArgumentError);
  });
});

describe("Socket.tcp resolv_timeout", () => {
  it("gives up on a slow name resolution", async () => {
    const { getaddrinfo } = Addrinfo;
    Addrinfo.getaddrinfo = () => new Promise(() => null);
    try {
      const error = Socket.tcp("slow.example", 80, null, null, { resolvTimeout: 0.01 });
      await expect(error).rejects.toThrow(SocketError);
      await expect(error).rejects.toThrow("Temporary failure in name resolution");
    } finally {
      Addrinfo.getaddrinfo = getaddrinfo;
    }
  });
});

describe.skipIf(process.platform !== "linux")("BasicSocket#setsockopt", () => {
  it("sets TCP_NODELAY and the keepalive options, and raises for any other", async () => {
    const server = await listen(0, () => null);
    const sock = await Socket.tcp("127.0.0.1", port(server));
    sockets.push(sock);
    expect(sock.setsockopt(Socket.IPPROTO_TCP, Socket.TCP_NODELAY, 1)).toBe(0);
    sock.setsockopt("SOCKET", "KEEPALIVE", true);
    sock.setsockopt("IPPROTO_TCP", "TCP_KEEPIDLE", 120);
    sock.setsockopt(Socket.SOL_TCP, Socket.TCP_KEEPINTVL, 15);
    sock.setsockopt("TCP", "KEEPCNT", 5);
    const ss = execFileSync("ss", ["-Htno", `dport = :${port(server)}`]).toString();
    expect(ss).toMatch(/keepalive,(1min5\d|2min|119|120)/);
    expect(() => sock.setsockopt("SOCKET", "RCVBUF", 1024)).toThrow(NotImplementedError);
    expect(() => sock.setsockopt("SOCKET", "KEEPALIVE", null)).toThrow(TypeError);
    sock.close();
    expect(() => sock.setsockopt("SOCKET", "KEEPALIVE", 1)).toThrow(IOError);
  });
});
