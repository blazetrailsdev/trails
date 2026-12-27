import { Redis, VERSION } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, OPTIONS, PORT } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestConnection", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("provides a meaningful inspect", () => {
    expect(r().inspect()).toBe(`#<Redis client v${VERSION} for redis://localhost:${PORT}/15>`);
  });

  it("connection with user and password", () =>
    t.targetVersion("6.0", () =>
      t.withAcl(async (username, password) => {
        const redis = new Redis({ ...OPTIONS, username, password });
        try {
          expect(await redis.ping()).toBe("PONG");
        } finally {
          await redis.close();
        }
      }),
    ));

  it("connection with default user and password", () =>
    t.targetVersion("6.0", () =>
      t.withDefaultUserPassword(async (_username, password) => {
        const redis = new Redis({ ...OPTIONS, password });
        try {
          expect(await redis.ping()).toBe("PONG");
        } finally {
          await redis.close();
        }
      }),
    ));

  it("connection information", () => {
    expect(r().connection.host).toBe("localhost");
    expect(r().connection.port).toBe(PORT);
    expect(r().connection.db).toBe(15);
    expect(r().connection.location).toBe(`localhost:${PORT}`);
    expect(r().connection.id).toBe(`redis://localhost:${PORT}/15`);
  });

  it("default id with host and port", () => {
    const redis = new Redis({ ...OPTIONS, host: "host", port: "1234" as never, db: 0 });
    expect(redis.connection.id).toBe("redis://host:1234");
  });

  it("default id with host and port and ssl", () => {
    const redis = new Redis({ ...OPTIONS, host: "host", port: "1234" as never, db: 0, ssl: true });
    expect(redis.connection.id).toBe("rediss://host:1234");
  });

  it("default id with host and port and explicit scheme", () => {
    const redis = new Redis({ ...OPTIONS, host: "host", port: "1234" as never, db: 0 });
    expect(redis.connection.id).toBe("redis://host:1234");
  });

  it("default id with path", () => {
    const redis = new Redis({ ...OPTIONS, path: "/tmp/redis.sock", db: 0 });
    expect(redis.connection.id).toBe("unix:///tmp/redis.sock");
  });

  it("default id with path and explicit scheme", () => {
    const redis = new Redis({ ...OPTIONS, path: "/tmp/redis.sock", db: 0 });
    expect(redis.connection.id).toBe("unix:///tmp/redis.sock");
  });

  it("override id", () => {
    const redis = new Redis({ ...OPTIONS, id: "test" });
    expect(redis.connection.id).toBe("test");
  });

  it("id inside multi", async () => {
    const redis = new Redis(OPTIONS);
    let id: unknown = null;
    let connectionId: unknown = null;

    try {
      await redis.multi(() => {
        id = redis.id;
        connectionId = redis.connection.id;
      });
    } finally {
      await redis.close();
    }

    expect(id).toBe(`redis://localhost:${PORT}/15`);
    expect(connectionId).toBe(`redis://localhost:${PORT}/15`);
  });
});
