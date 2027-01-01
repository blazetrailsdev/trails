import { readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { TLSSocket } from "node:tls";
import { afterEach, describe, expect, it } from "vitest";
import { Mysql2 } from "../lib/index.js";

const CLIENT_SSL = 0x800;
const CAPABILITIES = 0x00088200 | 0x1 | 0x8;
const path = (file: string) => new URL(`./fixtures/ssl/${file}`, import.meta.url).pathname;

const packet = (seq: number, body: Buffer) =>
  Buffer.concat([Buffer.from([body.length, 0, 0, seq]), body]);

function greeting(capabilities: number): Buffer {
  const flags = Buffer.alloc(4);
  flags.writeUInt32LE(capabilities >>> 0);
  return Buffer.concat([
    Buffer.from([10]),
    Buffer.from("8.4.0\0"),
    Buffer.from([1, 0, 0, 0]),
    Buffer.from("12345678\0"),
    flags.subarray(0, 2),
    Buffer.from([45, 2, 0]),
    flags.subarray(2),
    Buffer.from([21]),
    Buffer.alloc(10),
    Buffer.from("123456789012\0"),
    Buffer.from("caching_sha2_password\0"),
  ]);
}

describe("Mysql2::Client TLS", () => {
  let server: Server;
  const sockets = new Set<Socket>();

  const shutdown = async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  };
  afterEach(shutdown);

  async function serve(cert: string | null): Promise<{ port: number; passwords: string[] }> {
    const passwords: string[] = [];
    const login = (socket: Socket, seq: number, isSecure: boolean) => {
      socket.once("data", () => {
        const accept = (at: number) => {
          socket.write(packet(at, Buffer.from([0, 0, 0, 2, 0, 0, 0])));
          socket.once("data", () => socket.end());
        };
        if (cert === null) return accept(seq);
        socket.write(packet(seq, Buffer.from([1, 4])));
        socket.once("data", (data: Buffer) => {
          passwords.push(`${isSecure ? "tls" : "plain"}:${data.subarray(4).toString()}`);
          accept(seq + 2);
        });
      });
    };
    server = createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.write(packet(0, greeting(CAPABILITIES | (cert === null ? 0 : CLIENT_SSL))));
      socket.once("data", (data: Buffer) => {
        if ((data.readUInt32LE(4) & CLIENT_SSL) === 0) {
          login(socket, 2, false);
          socket.emit("data", data);
          return;
        }
        const size = 4 + data.readUIntLE(0, 3);
        socket.pause();
        if (data.length > size) socket.unshift(data.subarray(size));
        const secure = new TLSSocket(socket, {
          isServer: true,
          key: readFileSync(path("server.key")),
          cert: readFileSync(path(cert!)),
        });
        secure.on("error", () => {});
        login(secure, 3, true);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { port: (server.address() as AddressInfo).port, passwords };
  }

  const options = { host: "127.0.0.1", username: "u", password: "secret" };

  it("logs in over TLS with default options, as a user the server has not cached", async () => {
    const { port, passwords } = await serve("localhost.crt");
    const client = await Mysql2.Client.new({ ...options, port });
    await client.close();
    expect(passwords).toEqual(["tls:secret\0"]);
  });

  it("logs in with default options to a server without TLS", async () => {
    const { port } = await serve(null);
    const client = await Mysql2.Client.new({ ...options, port });
    expect(client.sslCipher()).toBeNull();
    await client.close();
  });

  it("raises CR_AUTH_PLUGIN_ERR for that user with ssl_mode DISABLED", async () => {
    const { port, passwords } = await serve("localhost.crt");
    const error = await Mysql2.Client.new({ ...options, port, sslMode: "disabled" }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Mysql2.Error);
    expect(error).toMatchObject({
      errorNumber: 2061,
      message:
        "Authentication plugin 'caching_sha2_password' reported error: Authentication requires secure connection.",
    });
    expect(passwords).toEqual([]);
  });

  it("raises CR_SSL_CONNECTION_ERROR for ssl_mode REQUIRED on a server without TLS", async () => {
    const { port } = await serve(null);
    await expect(
      Mysql2.Client.new({ ...options, port, sslMode: "required" }),
    ).rejects.toMatchObject({
      errorNumber: 2026,
      message: "SSL connection error: SSL is required but the server doesn't support it",
    });
  });

  it("checks an IP address host against the certificate for VERIFY_IDENTITY", async () => {
    const connect = async (cert: string) => {
      const { port, passwords } = await serve(cert);
      const client = await Mysql2.Client.new({
        ...options,
        port,
        sslMode: "verify_identity",
        sslca: path(cert),
      }).catch((e: unknown) => e as Error);
      if (client instanceof Mysql2.Client) await client.close();
      await shutdown();
      return { client, passwords };
    };
    const named = await connect("ip.crt");
    expect(named.client).toBeInstanceOf(Mysql2.Client);
    expect(named.passwords).toEqual(["tls:secret\0"]);

    const unnamed = await connect("localhost.crt");
    expect(unnamed.client).toBeInstanceOf(Mysql2.Error);
    expect(unnamed.client).toMatchObject({ errorNumber: 2026 });
    expect(unnamed.passwords).toEqual([]);
  });
});
