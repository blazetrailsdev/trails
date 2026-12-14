import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError, extend, OpenSSL, Process } from "@blazetrails/ruby-compat";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { HTTPCreated } from "@blazetrails/ruby-compat/net/http/responses";
import "../../test-helper.ts";
import { Connections } from "../../../lib/web-push/connections.ts";
import {
  HOST,
  IP,
  pinnedConnection,
  pushRequest,
  Server,
  withPushService,
} from "../../test-helpers/push-service.ts";

const SSLError = (OpenSSL as unknown as { SSL: { SSLError: new (m?: string) => Error } }).SSL
  .SSLError;
const OpenSSLError = OpenSSL.OpenSSLError;

function stubPid(pid: number): void {
  vi.spyOn(Process, "pid", "get").mockReturnValue(pid);
}

describe("WebPush::ConnectionsTest", () => {
  let connections: Connections;

  beforeEach(() => {
    connections = new Connections();
  });

  afterEach(() => {
    connections.shutdown();
    vi.restoreAllMocks();
  });

  it("a delivery to the same host and address reuses the open connection", async () => {
    await withPushService({}, async (server) => {
      for (const i of [0, 1]) {
        expect(
          await connections.request(pinnedConnection(server), pushRequest(`/push/${i}`)),
        ).toBeInstanceOf(HTTPCreated);
      }

      expect(server.connections).toBe(1);
      expect(server.requests).toEqual(["/push/0", "/push/1"]);
    });
  });

  it("a delivery to another address never reuses a connection", async () => {
    await withPushService({}, async (server) => {
      await connections.request(pinnedConnection(server), pushRequest());

      const other = pinnedConnection(server, "127.0.0.2");
      const start = vi.spyOn(other, "start").mockResolvedValue(other);
      const request = vi
        .spyOn(other, "request")
        .mockResolvedValue("sent_to_the_other_address" as never);
      expect(await connections.request(other, pushRequest())).toBe("sent_to_the_other_address");
      expect(start).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledTimes(1);
      expect(server.requests.length).toBe(1);
    });
  });

  it("a connection the push service closed while idle is replaced, and the push sent once", async () => {
    for (const hangUp of ["fin", "close_notify"] as const) {
      await withPushService({ hangUpAfterResponse: hangUp }, async (server) => {
        await connections.request(pinnedConnection(server), pushRequest("/push/0"));
        expect(await server.isHungUp()).toBeTruthy();

        expect(
          await connections.request(pinnedConnection(server), pushRequest("/push/1")),
        ).toBeInstanceOf(HTTPCreated);
        expect(server.connections).toBe(2);
        expect(server.requests).toEqual(["/push/0", "/push/1"]);
      });
    }
  });

  it("a certificate for another name is refused, and nothing is sent", async () => {
    await withPushService({ certificate: () => "other.test" }, async (server) => {
      await expect(connections.request(pinnedConnection(server), pushRequest())).rejects.toThrow(
        SSLError,
      );
      expect(server.requests).toHaveLength(0);
    });
  });

  it("a certificate for another name is refused when a dead connection is replaced too", async () => {
    await withPushService(
      {
        hangUpAfterResponse: "fin",
        certificate: (connection) => (connection === 1 ? HOST : "other.test"),
      },
      async (server) => {
        await connections.request(pinnedConnection(server), pushRequest());
        expect(await server.isHungUp()).toBeTruthy();

        await expect(connections.request(pinnedConnection(server), pushRequest())).rejects.toThrow(
          SSLError,
        );
        expect(server.requests.length).toBe(1);
      },
    );
  });

  it("a push the service may have received is not sent again", async () => {
    await withPushService({ dropRequest: (number) => number === 2 }, async (server) => {
      await connections.request(pinnedConnection(server), pushRequest("/push/0"));

      const error = await assertRaises([Connections.ConnectionLost], {}, () =>
        connections.request(pinnedConnection(server), pushRequest("/push/1")),
      );
      expect(error).not.toBeInstanceOf(OpenSSLError);
      expect(server.requests).toEqual(["/push/0", "/push/1"]);
      expect(server.connections).toBe(1);
    });
  });

  it("a push the service may have received on a new connection isn't reported as a TLS failure either", async () => {
    await withPushService({ dropRequest: (number) => number === 1 }, async (server) => {
      const error = await assertRaises([Connections.ConnectionLost], {}, () =>
        connections.request(pinnedConnection(server), pushRequest()),
      );
      expect(error).not.toBeInstanceOf(OpenSSLError);
      expect(server.requests.length).toBe(1);
    });
  });

  it("a TLS failure on a new connection before the push is written is reported as it is", async () => {
    const failingCheck = {
      beginTransport(): never {
        throw new SSLError("alert right after the handshake");
      },
    };

    await withPushService({}, async (server) => {
      const http = extend(pinnedConnection(server), failingCheck);
      await expect(connections.request(http, pushRequest())).rejects.toThrow(SSLError);
      expect(server.requests).toHaveLength(0);
    });
  });

  it("a certificate for another name when reconnecting a cleanly closed connection is reported, even if a new one would work", async () => {
    const certificates: Record<number, string> = { 2: "other.test" };
    await withPushService(
      {
        hangUpAfterResponse: "close_notify",
        certificate: (connection) => certificates[connection] ?? HOST,
      },
      async (server) => {
        await connections.request(pinnedConnection(server), pushRequest());
        expect(await server.isHungUp()).toBeTruthy();

        await expect(connections.request(pinnedConnection(server), pushRequest())).rejects.toThrow(
          SSLError,
        );
        expect(server.requests.length).toBe(1);
        expect(server.connections).toBe(2);
      },
    );
  });

  it("only new, direct TLS connections pinned to an address are pooled", async () => {
    await withPushService({}, async (server) => {
      const unpinned = new HTTP(HOST, server.port, null);
      unpinned.useSsl = true;
      const proxied = new HTTP(HOST, server.port, "127.0.0.1", 3128);
      proxied.ipaddr = IP;
      proxied.useSsl = true;
      const plain = pinnedConnection(server);
      plain.useSsl = false;
      const started = pinnedConnection(server);
      await started.start();

      try {
        for (const http of [unpinned, proxied, plain, started]) {
          await expect(connections.request(http, pushRequest())).rejects.toThrow(ArgumentError);
        }
        expect(server.requests).toHaveLength(0);
      } finally {
        await started.finish();
      }
    });
  });

  it("a forked process opens its own connections", async () => {
    await withPushService({}, async (server) => {
      await connections.request(pinnedConnection(server), pushRequest());

      stubPid(Process.pid + 1);
      await connections.request(pinnedConnection(server), pushRequest());
      expect(server.connections).toBe(2);
    });
  });

  it("a forked process shutting down leaves its parent's connections open", async () => {
    await withPushService({}, async (server) => {
      await connections.request(pinnedConnection(server), pushRequest());

      stubPid(Process.pid + 1);
      connections.shutdown();
      expect(await server.isHungUp({ within: 0.5 })).toBeFalsy();
    });
  });

  it("the idle pool closes connections beyond its bound", async () => {
    const bounded = new Connections({ maxIdle: 1 });
    let other: Server | null = null;

    await withPushService({}, async (server) => {
      try {
        other = await new Server().start();
        await bounded.request(pinnedConnection(server), pushRequest());
        await bounded.request(pinnedConnection(other), pushRequest());
        expect(await other.isHungUp()).toBeTruthy();
        expect(await server.isHungUp({ within: 0.1 })).toBeFalsy();

        await bounded.request(pinnedConnection(server), pushRequest());
        expect(server.connections).toBe(1);
      } finally {
        bounded.shutdown();
        await other?.stop();
      }
    });
  });

  it("idle connections are closed after the keep-alive timeout and on shutdown", async () => {
    const expiring = new Connections({ keepAliveTimeout: 0 });
    let other: Server | null = null;

    await withPushService({}, async (server) => {
      try {
        other = await new Server().start();
        await expiring.request(pinnedConnection(server), pushRequest());
        await expiring.request(pinnedConnection(other), pushRequest());
        expect(await server.isHungUp()).toBeTruthy();

        expiring.shutdown();
        expect(await other.isHungUp()).toBeTruthy();

        await expiring.request(pinnedConnection(server), pushRequest());
        expect(await server.isHungUp()).toBeTruthy();
      } finally {
        await other?.stop();
      }
    });
  });
});
