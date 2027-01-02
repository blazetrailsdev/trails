import { describe, it, expect, afterEach } from "vitest";
import { ConnectionUrlResolver } from "../../../lib/database-configurations/connection-url-resolver.js";
import { InheritableOptions } from "@blazetrails/activesupport";
import { InvalidURIError } from "@blazetrails/ruby-compat/uri/common";
import { protocolAdapters, setProtocolAdapters } from "../../../lib/active-record.js";

describe("ConnectionUrlResolver", () => {
  it("parses a standard postgresql URL", () => {
    const hash = new ConnectionUrlResolver(
      "postgresql://foo:bar@localhost:9000/foo_test?pool=5&timeout=3000",
    ).toHash();
    expect(hash).toMatchObject({
      adapter: "postgresql",
      host: "localhost",
      port: 9000,
      database: "foo_test",
      username: "foo",
      password: "bar",
      pool: "5",
      timeout: "3000",
    });
  });

  it("maps postgres scheme to postgresql adapter", () => {
    const hash = new ConnectionUrlResolver("postgres://localhost/foo").toHash();
    expect(hash.adapter).toBe("postgresql");
  });

  it("maps sqlite scheme to sqlite3 adapter", () => {
    const hash = new ConnectionUrlResolver("sqlite://localhost/foo").toHash();
    expect(hash.adapter).toBe("sqlite3");
  });

  it.each("node-sqlite bun-sqlite expo-sqlite libsql libsql-remote libsql-replica".split(" "))(
    "maps the %s scheme to that adapter, with the path sqlite3 gives",
    (adapter) => {
      expect(new ConnectionUrlResolver(`${adapter}:storage/x.sqlite3`).toHash()).toEqual({
        adapter,
        database: "storage/x.sqlite3",
      });
      expect(new ConnectionUrlResolver(`${adapter}:/var/x.sqlite3`).toHash()).toEqual({
        ...new ConnectionUrlResolver("sqlite3:/var/x.sqlite3").toHash(),
        adapter,
      });
    },
  );

  it("lowercases the scheme (case-insensitive per RFC 3986)", () => {
    const hash = new ConnectionUrlResolver("Postgres://localhost/foo").toHash();
    expect(hash.adapter).toBe("postgresql");
  });

  it("uses full path as database for sqlite3 opaque URIs", () => {
    const hash = new ConnectionUrlResolver("sqlite3:foo.db").toHash();
    expect(hash.adapter).toBe("sqlite3");
    expect(hash.database).toBe("foo.db");
  });

  it("strips leading slash from non-sqlite database path", () => {
    const hash = new ConnectionUrlResolver("mysql2://localhost/foo_test").toHash();
    expect(hash.database).toBe("foo_test");
  });

  it("decodes percent-encoded password", () => {
    const hash = new ConnectionUrlResolver("postgres://user:pa%40ss@localhost/db").toHash();
    expect(hash.password).toBe("pa@ss");
  });

  it("parses query parameters", () => {
    const hash = new ConnectionUrlResolver(
      "postgres://localhost/db?pool=5&reaping_frequency=2",
    ).toHash();
    expect(hash.pool).toBe("5");
    expect(hash.reapingFrequency).toBe("2");
  });

  it("parses query parameters on opaque URIs", () => {
    const hash = new ConnectionUrlResolver("sqlite3:foo.db?pool=5").toHash();
    expect(hash.database).toBe("foo.db");
    expect(hash.pool).toBe("5");
  });

  it("lets opaque-URI structural fields win over query params", () => {
    const hash = new ConnectionUrlResolver(
      "sqlite3:foo.db?database=ignored&adapter=ignored&pool=5",
    ).toHash();
    expect(hash.adapter).toBe("sqlite3");
    expect(hash.database).toBe("foo.db");
    expect(hash.pool).toBe("5");
  });

  it("omits blank values from the hash", () => {
    const hash = new ConnectionUrlResolver("postgres://localhost/db").toHash();
    expect(hash.username).toBeUndefined();
    expect(hash.password).toBeUndefined();
    expect(hash.port).toBeUndefined();
  });

  it("throws on empty URL", () => {
    expect(() => new ConnectionUrlResolver("")).toThrow(/empty/);
  });

  it("raises what URI::RFC2396_Parser#parse raises for a malformed URL", () => {
    expect(() => new ConnectionUrlResolver("postgres://user:secret@[invalid]:99/db")).toThrow(
      InvalidURIError,
    );
  });

  describe("protocol adapter mapping", () => {
    const saved = protocolAdapters();
    afterEach(() => {
      setProtocolAdapters(saved);
    });

    it("resolves through a mapping replaced via setProtocolAdapters", () => {
      setProtocolAdapters(new InheritableOptions({ custom: "postgresql" }));
      const hash = new ConnectionUrlResolver("custom://localhost/db").toHash();
      expect(hash.adapter).toBe("postgresql");
    });
  });

  it("treats a slash-leading scheme-only URL as a path, not an opaque", () => {
    expect(new ConnectionUrlResolver("C:/db/x.sqlite3").toHash()).toMatchObject({
      adapter: "c",
      database: "db/x.sqlite3",
    });
    expect(new ConnectionUrlResolver("sqlite3:/foo/bar").toHash()).toMatchObject({
      adapter: "sqlite3",
      database: "/foo/bar",
    });
  });
});
