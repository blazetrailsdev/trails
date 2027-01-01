import { readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket } from "node:tls";
import { afterEach, describe, expect, it } from "vitest";
import { PG } from "../lib/index.js";

const SSL_REQUEST = 80877103;
const ssl = (file: string) => readFileSync(new URL(`./support/ssl/${file}`, import.meta.url));

const message = (type: string, body: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length + 4);
  return Buffer.concat([Buffer.from(type), length, body]);
};
const READY = Buffer.concat([message("R", Buffer.alloc(4)), message("Z", Buffer.from("I"))]);
const REFUSED = message("E", Buffer.from("SFATAL\0C28000\0Mno pg_hba.conf entry\0\0"));

describe("PG::Connection sslmode", () => {
  let server: Server;
  const sockets = new Set<Socket>();

  afterEach(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  });

  async function serve(
    { offersTls, accepts }: { offersTls: boolean; accepts: "any" | "tls" | "plain" },
    path?: string,
  ): Promise<{ host: string; port: number; seen: string[] }> {
    const seen: string[] = [];
    const startup = (socket: Socket, kind: "tls" | "plain") => {
      seen.push(kind);
      if (accepts === "any" || accepts === kind) socket.write(READY);
      else socket.end(REFUSED);
    };
    server = createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      const first = (data: Buffer) => {
        if (data.readUInt32BE(4) !== SSL_REQUEST) return startup(socket, "plain");
        seen.push("request");
        if (!offersTls) {
          socket.write("N");
          socket.once("data", first);
          return;
        }
        socket.write("S");
        const secure = new TLSSocket(socket, {
          isServer: true,
          key: ssl("server.key"),
          cert: ssl("server.crt"),
        });
        secure.on("error", () => {});
        secure.once("data", () => startup(secure, "tls"));
      };
      socket.once("data", first);
    });
    await new Promise<void>((resolve) =>
      path === undefined ? server.listen(0, "127.0.0.1", resolve) : server.listen(path, resolve),
    );
    if (path !== undefined) return { host: tmpdir(), port: Number(path.split(".").at(-1)), seen };
    return { host: "127.0.0.1", port: (server.address() as AddressInfo).port, seen };
  }

  async function connect(at: { host: string; port: number }, sslmode?: string): Promise<void> {
    const conn = await PG.connect({
      host: at.host,
      port: at.port,
      user: "u",
      dbname: "d",
      ...(sslmode === undefined ? {} : { sslmode }),
    });
    await conn.finish();
  }

  it.each(["prefer", undefined])("sslmode=%s connects over TLS where offered", async (sslmode) => {
    const at = await serve({ offersTls: true, accepts: "any" });
    await connect(at, sslmode);
    expect(at.seen).toEqual(["request", "tls"]);
  });

  it.each(["prefer", undefined])(
    "sslmode=%s connects unencrypted where the server has no TLS",
    async (sslmode) => {
      const at = await serve({ offersTls: false, accepts: "any" });
      await connect(at, sslmode);
      expect(at.seen).toEqual(["request", "plain"]);
    },
  );

  it("sslmode=prefer retries unencrypted when the server refuses the TLS login", async () => {
    const at = await serve({ offersTls: true, accepts: "plain" });
    await connect(at, "prefer");
    expect(at.seen).toEqual(["request", "tls", "plain"]);
  });

  it("sslmode=allow connects unencrypted, and over TLS once refused", async () => {
    const open = await serve({ offersTls: true, accepts: "any" });
    await connect(open, "allow");
    expect(open.seen).toEqual(["plain"]);
    await new Promise((resolve) => server.close(resolve));

    const at = await serve({ offersTls: true, accepts: "tls" });
    await connect(at, "allow");
    expect(at.seen).toEqual(["plain", "request", "tls"]);
  });

  it("sslmode=allow raises the server's refusal where the server has no TLS", async () => {
    const at = await serve({ offersTls: false, accepts: "tls" });
    await expect(connect(at, "allow")).rejects.toThrow("no pg_hba.conf entry");
    await expect(connect(at, "require")).rejects.toThrow("does not support SSL");
  });

  it.each(["prefer", "allow", "require", "verify-full"])(
    "sslmode=%s tries no TLS on a Unix socket",
    async (sslmode) => {
      const port = 20000 + Math.floor(Math.random() * 40000);
      const at = await serve(
        { offersTls: true, accepts: "tls" },
        join(tmpdir(), `.s.PGSQL.${port}`),
      );
      await expect(connect(at, sslmode)).rejects.toThrow("no pg_hba.conf entry");
      expect(at.seen).toEqual(["plain"]);
    },
  );
});
