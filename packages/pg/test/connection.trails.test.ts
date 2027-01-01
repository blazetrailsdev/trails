import { readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { TLSSocket } from "node:tls";
import { describe, expect, it, vi } from "vitest";

describe("PG.connect", () => {
  it("raises LoadError when the pg npm package cannot be resolved", async () => {
    vi.resetModules();
    vi.doMock("pg", () => {
      throw Object.assign(new Error("Cannot find package 'pg'"), { code: "ERR_MODULE_NOT_FOUND" });
    });
    try {
      const { PG } = await import("../lib/index.js");
      const { LoadError } = await import("@blazetrails/ruby-compat");
      const error = await PG.connect({}).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LoadError);
      expect((error as InstanceType<typeof LoadError>).message).toBe("cannot load such file -- pg");
    } finally {
      vi.doUnmock("pg");
      vi.resetModules();
    }
  });
});

describe("PG::Connection.conndefaults", () => {
  async function withPgport<T>(
    pgport: string | null,
    block: (PG: typeof import("../lib/index.js").PG) => T,
  ): Promise<Awaited<T>> {
    const { PG } = await import("../lib/index.js");
    const { env, setEnv } = await import("@blazetrails/ruby-compat/process-adapter");
    const before = env.PGPORT;
    setEnv("PGPORT", pgport);
    try {
      return await block(PG);
    } finally {
      setEnv("PGPORT", before);
    }
  }

  it("answers an option's environment variable when it is set, else the compiled default", async () => {
    const port = (PG: typeof import("../lib/index.js").PG) =>
      PG.Connection.conndefaults().find((option) => option.keyword === "port");
    expect(await withPgport(null, port)).toMatchObject({ compiled: "5432", val: "5432" });
    expect(await withPgport("25507", port)).toMatchObject({ compiled: "5432", val: "25507" });
  });

  it("connects to PGPORT unless a port is given", async () => {
    const ports: unknown[] = [];
    await withPgport("25507", async (PG) => {
      const connectStart = vi
        .spyOn(PG.Connection, "connectStart")
        .mockImplementation(async (iopts: unknown) => {
          ports.push((iopts as { port: unknown }).port);
          return null as never;
        });
      try {
        await expect(PG.connect({ host: "127.0.0.1" })).rejects.toThrow();
        await expect(PG.connect({ host: "127.0.0.1", port: 25508 })).rejects.toThrow();
      } finally {
        connectStart.mockRestore();
      }
    });
    expect(ports).toEqual(["25507", "25508"]);
  });
});

describe("PG::Connection escaping", () => {
  async function pg() {
    const { PG } = await import("../lib/index.js");
    return PG;
  }

  function conn(PG: Awaited<ReturnType<typeof pg>>, standardConformingStrings = "on") {
    return Object.assign(Object.create(PG.Connection.prototype), {
      parameterStatuses: { standard_conforming_strings: standardConformingStrings },
    }) as import("../lib/connection.js").Connection;
  }

  it("escape_bytea matches PQescapeBytea without a connection", async () => {
    const PG = await pg();
    expect(PG.Connection.escapeBytea("")).toBe("");
    expect(PG.Connection.escapeBytea(Uint8Array.of(0x00))).toBe("\\\\000");
    expect(PG.Connection.escapeBytea(Uint8Array.of(0x5c))).toBe("\\\\\\\\");
    expect(PG.Connection.escapeBytea(Uint8Array.of(0xff))).toBe("\\\\377");
  });

  it("escape_bytea matches PQescapeByteaConn on a connection", async () => {
    const PG = await pg();
    const c = conn(PG);
    expect(c.escapeBytea("")).toBe("\\x");
    expect(c.escapeBytea(Uint8Array.of(0x00))).toBe("\\x00");
    expect(c.escapeBytea(Uint8Array.of(0x5c))).toBe("\\x5c");
    expect(c.escapeBytea(Uint8Array.of(0xff))).toBe("\\xff");
    expect(conn(PG, "off").escapeBytea(Uint8Array.of(0xff))).toBe("\\\\xff");
    expect(c.unescapeBytea(c.escapeBytea("a\\\u0000"))).toEqual(Uint8Array.of(0x61, 0x5c, 0x00));
  });

  it("escape_string doubles backslashes only without standard_conforming_strings", async () => {
    const PG = await pg();
    expect(PG.Connection.escapeString("a\\b'c")).toBe("a\\\\b''c");
    expect(PG.Connection.escape).toBe(PG.Connection.escapeString);
    expect(conn(PG).escape("a\\b'c")).toBe("a\\b''c");
    expect(conn(PG, "off").escapeString("a\\b'c")).toBe("a\\\\b''c");
  });

  it("quote_ident quotes a string or an Array and raises on a null byte", async () => {
    const PG = await pg();
    const { ArgumentError } = await import("@blazetrails/ruby-compat");
    expect(PG.Connection.quoteIdent('b"c')).toBe('"b""c"');
    expect(PG.Connection.quoteIdent(["a", 'b"c'])).toBe('"a"."b""c"');
    expect(conn(PG).quoteIdent("t")).toBe('"t"');
    expect(() => PG.Connection.quoteIdent("a\u0000b")).toThrow(ArgumentError);
    expect(() => PG.Connection.quoteIdent("a\u0000b")).toThrow("string contains null byte");
  });

  it("unescape_bytea is one body for both forms", async () => {
    const PG = await pg();
    expect(PG.Connection.unescapeBytea("\\x6869")).toEqual(new TextEncoder().encode("hi"));
    expect(conn(PG).unescapeBytea("a\\134\\000b")).toEqual(Uint8Array.of(0x61, 0x5c, 0x00, 0x62));
  });
});

describe("PG::Connection frozen", () => {
  it("raises FrozenError before reaching the server", async () => {
    const { PG } = await import("../lib/index.js");
    const { FrozenError } = await import("@blazetrails/ruby-compat");
    const c = Object.assign(Object.create(PG.Connection.prototype), {
      client: {},
      inspect: () => "#<PG::Connection>",
      readyForQuery: "I",
      _cmdQueue: [],
      _results: [],
    }) as import("../lib/connection.js").Connection;
    Object.freeze(c);
    await expect(c.exec("")).rejects.toThrow(FrozenError);
    expect(() => c.sendQuery("")).toThrow(FrozenError);
    await expect(c.execPrepared("a", [])).rejects.toThrow(FrozenError);
    await expect(c.finish()).rejects.toThrow(FrozenError);
    expect(c.isFinished()).toBeFalsy();
  });
});

describe("PG::Connection TLS server name", () => {
  async function clientHello(options: Record<string, unknown>): Promise<string> {
    const { PG } = await import("../lib/index.js");
    let hello = "";
    const server = createServer((socket) => {
      socket.on("error", () => {});
      socket.once("data", () => {
        socket.write("S");
        socket.once("data", (data) => {
          hello = data.toString("latin1");
          socket.destroy();
        });
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      await expect(
        PG.connect({ hostaddr: "127.0.0.1", port, user: "u", dbname: "d", ...options }),
      ).rejects.toThrow(PG.ConnectionBad);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    expect(hello).not.toBe("");
    return hello;
  }

  it.each(["require", "verify-full"])(
    "sends the host name, not the resolved address, with sslmode=%s",
    async (sslmode) => {
      const sslrootcert = fileURLToPath(new URL("./support/ssl/server.crt", import.meta.url));
      expect(await clientHello({ host: "db.example.test", sslmode, sslrootcert })).toContain(
        "db.example.test",
      );
    },
  );

  it("sends none for an IP address or sslsni=0", async () => {
    expect(await clientHello({ host: "127.0.0.1", sslmode: "require" })).not.toContain("127.0.0.1");
    expect(
      await clientHello({ host: "db.example.test", sslmode: "require", sslsni: "0" }),
    ).not.toContain("db.example.test");
  });
});

describe("PG::Connection certificate name check", () => {
  const ssl = (file: string) =>
    readFileSync(new URL(`./support/ssl/${file}`, import.meta.url), "utf8");

  async function isAccepted(options: Record<string, unknown>): Promise<boolean> {
    const { PG } = await import("../lib/index.js");
    let startup = false;
    const server = createServer((socket) => {
      socket.on("error", () => {});
      socket.once("data", () => {
        socket.write("S");
        const secure = new TLSSocket(socket, {
          isServer: true,
          key: ssl("server.key"),
          cert: ssl("server.crt"),
        });
        secure.on("error", () => {});
        secure.once("data", () => {
          startup = true;
          secure.destroy();
        });
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      await expect(
        PG.connect({
          hostaddr: "127.0.0.1",
          port,
          user: "u",
          dbname: "d",
          sslrootcert: fileURLToPath(new URL("./support/ssl/server.crt", import.meta.url)),
          ...options,
        }),
      ).rejects.toThrow(PG.ConnectionBad);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    return startup;
  }

  it.each(["1", "0"])("verify-full checks the host with sslsni=%s", async (sslsni) => {
    const sslmode = "verify-full";
    expect(await isAccepted({ host: "db.example.test", sslmode, sslsni })).toBe(true);
    expect(await isAccepted({ host: "other.example.test", sslmode, sslsni })).toBe(false);
  });

  it("verify-ca checks the chain alone", async () => {
    expect(await isAccepted({ host: "other.example.test", sslmode: "verify-ca" })).toBe(true);
  });
});
