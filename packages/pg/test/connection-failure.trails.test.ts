import { generateKeyPairSync } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type SecureVersion, TLSSocket } from "node:tls";
import { fileURLToPath } from "node:url";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PG } from "../lib/index.js";

const SSL_REQUEST = 80877103;
const SERVER_CRT = fileURLToPath(new URL("./support/ssl/server.crt", import.meta.url));
const SERVER_KEY = fileURLToPath(new URL("./support/ssl/server.key", import.meta.url));
const IS_RUNNING = "\n\tIs the server running on that host and accepting TCP/IP connections?\n";

const message = (type: string, body: Buffer | string) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(Buffer.byteLength(body) + 4);
  return Buffer.concat([Buffer.from(type), length, Buffer.from(body)]);
};
const authentication = (code: number, body = "") =>
  message("R", Buffer.concat([Buffer.from([0, 0, 0, code]), Buffer.from(body)]));
const TRUST = Buffer.concat([authentication(0), message("Z", "I")]);
const CLEARTEXT = authentication(3);
const SCRAM = authentication(10, "SCRAM-SHA-256\0\0");
const SCRAM_PLUS = authentication(10, "SCRAM-SHA-256-PLUS\0SCRAM-SHA-256\0\0");
const fatal = (code: string, fields: string) =>
  message("E", `SFATAL\0VFATAL\0C${code}\0${fields}\0\0`);
const REFUSED = fatal("28000", "Mno pg_hba.conf entry");

const CLOSED =
  "server closed the connection unexpectedly\n" +
  "\tThis probably means the server terminated abnormally\n" +
  "\tbefore or while processing the request.\n";
const RESET = Buffer.from("reset");

const servers: Server[] = [];
const sockets = new Set<Socket>();

const pghost = env["PGHOST"];
const saved: [string, string | undefined][] = [];
const stubEnv = (name: string, value: string | undefined) => {
  saved.push([name, env[name]]);
  setEnv(name, value);
};
beforeAll(() => setEnv("PGHOST", undefined));
afterAll(() => setEnv("PGHOST", pghost));
afterEach(() => saved.splice(0).forEach(([name, value]) => setEnv(name, value)));

afterEach(async () => {
  vi.restoreAllMocks();
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
});

async function serve(
  reply: Buffer | null,
  {
    offersTls = false,
    requestCert = true,
    sslReply = "",
    maxVersion = undefined as SecureVersion | undefined,
  } = {},
): Promise<{ port: number; received: string[]; clientCerts: (string | undefined)[] }> {
  const received: string[] = [];
  const clientCerts: (string | undefined)[] = [];
  const tls = { key: await readFile(SERVER_KEY), cert: await readFile(SERVER_CRT) };
  const startup = (socket: Socket) => {
    socket.on("data", (data: Buffer) => received.push(data.toString("latin1")));
    if (reply === null) return;
    if (reply === RESET) return void socket.resetAndDestroy();
    if (reply[0] === "E".charCodeAt(0)) socket.end(reply);
    else socket.write(reply);
  };
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    const first = (data: Buffer) => {
      if (data.readUInt32BE(4) !== SSL_REQUEST) return startup(socket);
      if (sslReply !== "") return void socket.write(sslReply);
      if (!offersTls) {
        socket.write("N");
        socket.once("data", first);
        return;
      }
      socket.write("S");
      const secure = new TLSSocket(socket, {
        isServer: true,
        requestCert,
        maxVersion,
        rejectUnauthorized: false,
        ...tls,
      });
      secure.on("error", () => {});
      secure.once("data", () => {
        clientCerts.push(secure.getPeerX509Certificate()?.subject);
        startup(secure);
      });
    };
    socket.once("data", first);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, received, clientCerts };
}

async function connect(options: Record<string, unknown>): Promise<void> {
  const conn = await PG.connect({ user: "u", dbname: "d", password: "secret", ...options });
  await conn.finish();
}

async function failure(options: Record<string, unknown>): Promise<Error> {
  const error = await connect(options).then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PG.ConnectionBad);
  return error as Error;
}

const at = (address: string, port: number) =>
  `connection to server at "${address}", port ${port} failed: `;

describe("PG::ConnectionBad from a failed connect", () => {
  it("holds the reason of every address tried, in order", async () => {
    const { port } = await serve(REFUSED);
    const error = await failure({
      host: "a,b",
      hostaddr: "127.0.0.2,127.0.0.1",
      port: `1,${port}`,
    });
    expect(error.message).toBe(
      `${at("127.0.0.2", 1)}Connection refused${IS_RUNNING}` +
        `${at("127.0.0.1", port)}FATAL:  no pg_hba.conf entry\n`,
    );
  });

  it("keeps the driver's last error as its cause", async () => {
    const { port } = await serve(REFUSED);
    const { cause } = await failure({ hostaddr: "127.0.0.2,127.0.0.1", port: `1,${port}` });
    expect(cause).toBeInstanceOf(pg.DatabaseError);
    expect((cause as pg.DatabaseError).code).toBe("28000");
  });

  it("stops at an address whose server refuses the login", async () => {
    const { port } = await serve(REFUSED);
    const error = await failure({ hostaddr: "127.0.0.1,127.0.0.2", port: `${port},1` });
    expect(error.message).toBe(`${at("127.0.0.1", port)}FATAL:  no pg_hba.conf entry\n`);
  });

  it("tries the next address when the server cannot accept connections now", async () => {
    const { port } = await serve(fatal("57P03", "Mstarting up\0Ddet\0Hhint"));
    const error = await failure({
      hostaddr: "127.0.0.1,127.0.0.2",
      port: `${port},1`,
      sslmode: "disable",
    });
    expect(error.message).toBe(
      `${at("127.0.0.1", port)}FATAL:  starting up\nDETAIL:  det\nHINT:  hint\n` +
        `${at("127.0.0.2", 1)}Connection refused${IS_RUNNING}`,
    );
  });

  it.each(["allow", "prefer"])(
    "sslmode=%s reports a server that is starting up once, then tries the next address",
    async (sslmode) => {
      const up = await serve(TRUST);
      for (const offersTls of [false, true]) {
        const { port } = await serve(fatal("57P03", "Mstarting up"), { offersTls });
        const options = { hostaddr: "127.0.0.1,127.0.0.1", sslmode };
        await connect({ ...options, port: `${port},${up.port}` });
        const error = await failure({ ...options, port: `${port},1` });
        expect(error.message).toBe(
          `${at("127.0.0.1", port)}FATAL:  starting up\n` +
            `${at("127.0.0.1", 1)}Connection refused${IS_RUNNING}`,
        );
      }
    },
  );

  it.each([
    ["E", "server sent an error response during SSL exchange"],
    ["H", "received invalid response to SSL negotiation: H"],
  ])("does not fall back to plaintext on an SSL reply of %s", async (sslReply, expected) => {
    const { port, received } = await serve(TRUST, { sslReply });
    const error = await failure({ hostaddr: "127.0.0.1", port, sslmode: "prefer" });
    expect(error.message).toBe(`${at("127.0.0.1", port)}${expected}\n`);
    expect(received).toEqual([]);
  });

  it.each([false, true])("names a reply that is not PostgreSQL's (TLS: %s)", async (offersTls) => {
    const { port } = await serve(Buffer.from("HTTP/1.1 400\r\n\r\n"), { offersTls });
    const sslmode = offersTls ? "require" : "disable";
    expect((await failure({ hostaddr: "127.0.0.1", port, sslmode })).message).toBe(
      `${at("127.0.0.1", port)}expected authentication request from server, but received H\n`,
    );
  });

  it("raises for host and port lists of different lengths", async () => {
    const hostaddr = "127.0.0.1,127.0.0.2";
    expect((await failure({ hostaddr, port: "1,2,3" })).message).toBe(
      "could not match 3 port numbers to 2 hosts\n",
    );
    expect((await failure({ hostaddr, host: "a", port: 1 })).message).toBe(
      "could not match 1 host names to 2 hostaddr values\n",
    );
  });

  it.each(["nothost", "localhost", "1.2.3.4.5"])("hostaddr %s is no address", async (hostaddr) => {
    expect((await failure({ hostaddr, port: 1 })).message).toBe(
      `could not parse network address "${hostaddr}": Name or service not known\n`,
    );
  });

  it("holds both attempts of sslmode=allow", async () => {
    const { port } = await serve(REFUSED);
    const error = await failure({ hostaddr: "127.0.0.1", port, sslmode: "allow" });
    expect(error.message).toBe(
      `${at("127.0.0.1", port)}FATAL:  no pg_hba.conf entry\n` +
        `${at("127.0.0.1", port)}server does not support SSL, but SSL was required\n`,
    );
  });

  it("names a host that does not resolve", async () => {
    const error = await failure({ host: "nope.invalid,127.0.0.2", port: 1 });
    expect(error.message).toMatch(
      /^could not translate host name "nope.invalid" to address: (Name or service not known|Temporary failure in name resolution)\n/,
    );
    expect(error.message).toContain(`\n${at("127.0.0.2", 1)}Connection refused`);
  });

  it("names a Unix socket", async () => {
    const error = await failure({ host: "/nonexistent", port: 5 });
    expect(error.message).toBe(
      'connection to server on socket "/nonexistent/.s.PGSQL.5" failed: No such file or ' +
        "directory\n\tIs the server running locally and accepting connections on that socket?\n",
    );
  });

  it("names the host beside the address it resolved to", async () => {
    const { port } = await serve(REFUSED);
    const conn = await PG.Connection.connectStart({ host: "localhost", port, sslmode: "disable" });
    while (conn.connectPoll() !== PG.PGRES_POLLING_FAILED)
      await new Promise((resolve) => setTimeout(resolve, 5));
    expect(conn.errorMessage()).toBe(
      `connection to server at "localhost" (127.0.0.1), port ${port} failed: ` +
        "FATAL:  no pg_hba.conf entry\n",
    );
    await conn.finish();
  });

  it("goes on to the remaining hosts once connect_timeout expires", async () => {
    const { port } = await serve(null);
    const error = await failure({
      hostaddr: "127.0.0.1,127.0.0.2",
      port: `${port},1`,
      sslmode: "disable",
      connectTimeout: 1,
    });
    expect(error.message).toBe(
      `${at("127.0.0.1", port)}timeout expired\n` +
        `${at("127.0.0.2", 1)}Connection refused${IS_RUNNING}`,
    );
  });

  it("tries a host that hangs once when an earlier host failed", async () => {
    const { port } = await serve(null);
    const error = await failure({
      hostaddr: "127.0.0.2,127.0.0.1,127.0.0.3",
      port: `1,${port},1`,
      sslmode: "disable",
      connectTimeout: 1,
    });
    expect(error.message).toBe(
      `${at("127.0.0.2", 1)}Connection refused${IS_RUNNING}` +
        `${at("127.0.0.1", port)}timeout expired\n` +
        `${at("127.0.0.3", 1)}Connection refused${IS_RUNNING}`,
    );
  });

  it("asks whether the server is running after any failed connect", async () => {
    expect((await failure({ hostaddr: "255.255.255.255", port: 1 })).message).toBe(
      `${at("255.255.255.255", 1)}Network is unreachable${IS_RUNNING}`,
    );
    expect((await failure({ host: "/etc/passwd", port: 5 })).message).toBe(
      'connection to server on socket "/etc/passwd/.s.PGSQL.5" failed: Not a directory\n' +
        "\tIs the server running locally and accepting connections on that socket?\n",
    );
  });

  it("reports a reset after connecting as a closed connection", async () => {
    const { port } = await serve(RESET);
    const error = await failure({ hostaddr: "127.0.0.1", port, sslmode: "disable" });
    expect(error.message).toBe(at("127.0.0.1", port) + CLOSED);
  });

  it("reports an invalid port and tries the next host", async () => {
    const options = { hostaddr: "127.0.0.1,127.0.0.2" };
    expect((await failure({ ...options, port: "99999,1" })).message).toBe(
      `invalid port number: "99999"\n${at("127.0.0.2", 1)}Connection refused${IS_RUNNING}`,
    );
    expect((await failure({ ...options, port: "abc,1" })).message).toBe(
      'invalid integer value "abc" for connection option "port"\n',
    );
  });

  it("connect_start reads the environment", async () => {
    const { port } = await serve(TRUST);
    stubEnv("PGSSLMODE", "verify-full");
    stubEnv("PGSSLROOTCERT", "/nope");
    stubEnv("PGCHANNELBINDING", "require");
    const conn = await PG.Connection.connectStart({ hostaddr: "127.0.0.1", port });
    while (conn.connectPoll() === PG.PGRES_POLLING_READING)
      await new Promise((resolve) => setTimeout(resolve, 5));
    expect(conn.errorMessage()).toBe(
      `${at("127.0.0.1", port)}server does not support SSL, but SSL was required\n`,
    );
    await conn.finish();
  });

  it("takes sslmode from PGREQUIRESSL, or from a system PGSSLROOTCERT", () => {
    stubEnv("PGSSLMODE", undefined);
    stubEnv("PGREQUIRESSL", "1");
    expect(PG.Connection.conndefaultsHash().sslmode).toBe("require");
    stubEnv("PGREQUIRESSL", undefined);
    stubEnv("PGSSLROOTCERT", "system");
    expect(PG.Connection.conndefaultsHash().sslmode).toBe("verify-full");
  });
});

describe("PG::Connection TLS files", () => {
  let dir: string;
  const verified = { hostaddr: "127.0.0.1", host: "db.example.test", sslmode: "verify-full" };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "pg-ssl-"));
    await writeFile(join(dir, "junk"), "junk", { mode: 0o600 });
    await writeFile(join(dir, "client.key"), await readFile(SERVER_KEY), { mode: 0o600 });
    await mkdir(join(dir, "locked"), { mode: 0o000 });
    await writeFile(join(dir, "open.key"), await readFile(SERVER_KEY));
    await chmod(join(dir, "open.key"), 0o644);
    const pem = { type: "pkcs8", format: "pem" } as const;
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export(pem);
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export(pem);
    await writeFile(join(dir, "rsa.key"), rsa, { mode: 0o600 });
    await writeFile(join(dir, "other.key"), other, { mode: 0o600 });
  });
  afterAll(() => rm(dir, { recursive: true }));

  it("verify-full trusts a server only sslrootcert vouches for", async () => {
    const { port } = await serve(TRUST, { offersTls: true });
    await connect({ ...verified, port, sslrootcert: SERVER_CRT });
    expect((await failure({ ...verified, port, sslrootcert: "system" })).message).toBe(
      `${at("127.0.0.1", port)}SSL error: certificate verify failed\n`,
    );
  });

  it.each(["verify-ca", "verify-full"])("%s needs its root certificate file", async (sslmode) => {
    const { port } = await serve(TRUST, { offersTls: true });
    const sslrootcert = join(dir, "missing.crt");
    expect((await failure({ ...verified, port, sslmode, sslrootcert })).message).toBe(
      `${at("127.0.0.1", port)}root certificate file "${sslrootcert}" does not exist\n` +
        "Either provide the file, use the system's trusted roots with sslrootcert=system, " +
        "or change sslmode to disable server certificate verification.\n",
    );
    await connect({ ...verified, port, sslmode: "require", sslrootcert });
  });

  it("raises for a root certificate file that holds none", async () => {
    const { port } = await serve(TRUST, { offersTls: true });
    const sslrootcert = join(dir, "junk");
    expect((await failure({ ...verified, port, sslrootcert })).message).toContain(
      `could not read root certificate file "${sslrootcert}"`,
    );
  });

  it("raises for a root certificate file with a broken certificate", async () => {
    const { port } = await serve(TRUST, { offersTls: true });
    const sslrootcert = join(dir, "broken.crt");
    const [begin, body, ...rest] = (await readFile(SERVER_CRT, "utf8")).split("\n");
    const broken = [begin, `AAAA${body.slice(4)}`, ...rest].join("\n");
    await writeFile(sslrootcert, (await readFile(SERVER_CRT, "utf8")) + broken);
    expect((await failure({ ...verified, port, sslrootcert })).message).toBe(
      `${at("127.0.0.1", port)}could not read root certificate file "${sslrootcert}": wrong tag\n`,
    );
  });

  it("verify-full with only hostaddr has no host name to check", async () => {
    const { port } = await serve(TRUST, { offersTls: true });
    const options = { hostaddr: "127.0.0.1", port, sslrootcert: SERVER_CRT };
    expect((await failure({ ...options, sslmode: "verify-full" })).message).toBe(
      `${at("127.0.0.1", port)}host name must be specified for a verified SSL connection\n`,
    );
    await connect({ ...options, sslmode: "verify-ca" });
  });

  it("verify-full names the certificate's host when it is another", async () => {
    const { port } = await serve(TRUST, { offersTls: true });
    const options = { ...verified, host: "other.test", port, sslrootcert: SERVER_CRT };
    expect((await failure(options)).message).toBe(
      `${at("127.0.0.1", port)}server certificate for "db.example.test" does not match host ` +
        'name "other.test"\n',
    );
  });

  it("sslrootcert=system refuses a weaker sslmode", async () => {
    expect(
      (await failure({ hostaddr: "127.0.0.1", sslmode: "require", sslrootcert: "system" })).message,
    ).toBe('weak sslmode "require" may not be used with sslrootcert=system (use "verify-full")\n');
  });

  it("sends sslcert and sslkey", async () => {
    const { port, clientCerts } = await serve(TRUST, { offersTls: true });
    const options = { hostaddr: "127.0.0.1", port, sslmode: "require", sslcert: SERVER_CRT };
    await connect({ ...options, sslkey: join(dir, "client.key") });
    await connect({ ...options, sslkey: join(dir, "missing.key"), sslcertmode: "disable" });
    await connect({ ...options, sslcert: join(dir, "missing.crt") });
    expect(clientCerts).toEqual(["CN=db.example.test", undefined, undefined]);
  });

  it("raises for an sslcert it cannot look up", async () => {
    const { port } = await serve(TRUST, { offersTls: true });
    const sslcert = join(dir, "locked", "client.crt");
    const options = { hostaddr: "127.0.0.1", port, sslmode: "require", sslcert };
    expect((await failure(options)).message).toBe(
      `${at("127.0.0.1", port)}could not open certificate file "${sslcert}": Permission denied\n`,
    );
    await connect({ ...options, sslcert: join(dir, "junk", "client.crt") });
  });

  it.each(["TLSv1.2", "TLSv1.3"] as const)(
    "sslcertmode=require needs the server to ask for a certificate over %s",
    async (maxVersion) => {
      const options = { hostaddr: "127.0.0.1", sslmode: "require", sslcertmode: "require" };
      const silent = await serve(TRUST, { offersTls: true, requestCert: false, maxVersion });
      const asking = await serve(TRUST, { offersTls: true, maxVersion });
      const cert = { sslcert: SERVER_CRT, sslkey: join(dir, "client.key") };
      expect((await failure({ ...options, ...cert, port: silent.port })).message).toBe(
        `${at("127.0.0.1", silent.port)}server did not request an SSL certificate\n`,
      );
      expect((await failure({ ...options, port: asking.port })).message).toBe(
        `${at("127.0.0.1", asking.port)}server accepted connection without a valid SSL certificate\n`,
      );
      await connect({ ...options, ...cert, port: asking.port });
    },
  );

  it("has no default files without a home directory", async () => {
    vi.spyOn(Dir, "home").mockImplementation(() => {
      throw new ArgumentError("couldn't find HOME environment -- expanding '~'");
    });
    const { port } = await serve(TRUST, { offersTls: true });
    const options = { hostaddr: "127.0.0.1", port, host: "db.example.test" };
    await connect({ ...options, sslmode: "require" });
    expect((await failure({ ...options, sslmode: "verify-full" })).message).toContain(
      `${at("127.0.0.1", port)}could not get home directory to locate root certificate file\n`,
    );
    const error = await failure({ ...options, sslmode: "require", sslcert: SERVER_CRT });
    expect(error.message).toBe(
      `${at("127.0.0.1", port)}certificate does not match private key file "": ` +
        "no private key assigned\n",
    );
  });

  it.each([
    ["missing.key", (key: string) => `certificate present, but not private key file "${key}"`],
    [
      "rsa.key",
      (key: string) =>
        `certificate does not match private key file "${key}": no certificate assigned`,
    ],
    ["other.key", (key: string) => `could not load private key file "${key}": key values mismatch`],
    ["junk", (key: string) => `could not load private key file "${key}"`],
    ["open.key", (key: string) => `private key file "${key}" has group or world access`],
    ["", (key: string) => `private key file "${key}" is not a regular file`],
  ])("raises for an unusable sslkey %j", async (name, expected) => {
    const { port } = await serve(TRUST, { offersTls: true });
    const sslkey = join(dir, name);
    const options = { hostaddr: "127.0.0.1", port, sslcert: SERVER_CRT, sslkey };
    expect((await failure({ ...options, sslmode: "require" })).message).toContain(
      at("127.0.0.1", port) + expected(sslkey),
    );
  });
});

describe("PG::Connection channel_binding", () => {
  const options = { hostaddr: "127.0.0.1", sslmode: "require" };

  it.each([
    ["require", "p=tls-server-end-point,,"],
    ["prefer", "p=tls-server-end-point,,"],
    ["disable", "n,,"],
  ])("channel_binding=%s starts SCRAM with %s", async (channelBinding, gs2Header) => {
    const { port, received } = await serve(SCRAM_PLUS, { offersTls: true });
    await failure({ ...options, port, channelBinding, connectTimeout: 1 });
    expect(received.join("")).toContain(gs2Header);
  });

  it.each([
    ["trust", TRUST, "channel binding required, but server authenticated client without"],
    ["cleartext", CLEARTEXT, "channel binding required but not supported by server's"],
    ["SCRAM", SCRAM, "channel binding is required, but server did not offer"],
  ])("require refuses a server that asks for %s", async (_name, reply, expected) => {
    const { port, received } = await serve(reply, { offersTls: true });
    expect((await failure({ ...options, port, channelBinding: "require" })).message).toContain(
      at("127.0.0.1", port) + expected,
    );
    expect(received.join("")).toBe("");
  });

  it("require refuses an unencrypted connection", async () => {
    const { port } = await serve(SCRAM_PLUS);
    expect(
      (await failure({ ...options, port, sslmode: "disable", channelBinding: "require" })).message,
    ).toBe(`${at("127.0.0.1", port)}channel binding required, but SSL not in use\n`);
  });

  it("raises for a value libpq does not know", async () => {
    expect((await failure({ ...options, channelBinding: "maybe" })).message).toBe(
      'invalid channel_binding value: "maybe"\n',
    );
  });
});
