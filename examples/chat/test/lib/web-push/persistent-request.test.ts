import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError, TCPSocket } from "@blazetrails/ruby-compat";
import { URI } from "@blazetrails/ruby-compat/uri";
import { WebPush } from "@blazetrails/web-push";
import { WEB_PUSH_PUBLIC_TEST_IP } from "../../test-helper.ts";
import { Connections } from "../../../lib/web-push/connections.ts";
import { Pool } from "../../../lib/web-push/pool.ts";
import { HOST, IP, withPushService, type Server } from "../../test-helpers/push-service.ts";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/test123";
const PROXY_KEYS = ["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY"];

class PinnedToIp extends Error {}

function expectOpens(refused: (host: string) => boolean) {
  return vi
    .spyOn(TCPSocket, "open")
    .mockImplementation(async (host: string, port: number | bigint | string) => {
      if (refused(host)) throw new Error(`TCPSocket.open(${host}) must not be called`);
      if (host === WEB_PUSH_PUBLIC_TEST_IP && Number(port) === 443) throw new PinnedToIp();
      throw new Error(`unexpected TCPSocket.open(${host}, ${port})`);
    });
}

async function withProxyEnv(block: () => Promise<void>): Promise<void> {
  const saved = Object.fromEntries(PROXY_KEYS.map((k) => [k, process.env[k]]));
  for (const k of PROXY_KEYS) process.env[k] = "http://proxy.internal:3128";
  try {
    await block();
  } finally {
    for (const k of PROXY_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

const payloadSend = (options: Record<string, unknown>): Promise<unknown> =>
  (WebPush as unknown as { payloadSend(o: Record<string, unknown>): Promise<unknown> }).payloadSend(
    options,
  );

describe("WebPush::PersistentRequestTest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function deliverTo(
    server: Server,
    { connection }: { connection: unknown },
  ): Promise<unknown> {
    return await payloadSend({
      message: "",
      endpoint: `https://${HOST}:${server.port}/fcm/send/test123`,
      endpointIp: IP,
      p256dh: "",
      auth: "",
      vapid: {},
      connection,
      urgency: "high",
    });
  }

  it("pins delivery to endpoint_ip instead of re-resolving the host", async () => {
    const host = (URI.parse(ENDPOINT) as { host: string }).host;
    expectOpens((h) => h === host);

    await expect(
      payloadSend({
        message: "",
        endpoint: ENDPOINT,
        endpointIp: WEB_PUSH_PUBLIC_TEST_IP,
        p256dh: "",
        auth: "",
        vapid: {},
        urgency: "high",
      }),
    ).rejects.toThrow(PinnedToIp);
  });

  it("ignores proxy env so the pin can't be routed through a re-resolving proxy", async () => {
    await withProxyEnv(async () => {
      expectOpens((h) => h === "proxy.internal");

      await expect(
        payloadSend({
          message: "",
          endpoint: ENDPOINT,
          endpointIp: WEB_PUSH_PUBLIC_TEST_IP,
          p256dh: "",
          auth: "",
          vapid: {},
          urgency: "high",
        }),
      ).rejects.toThrow(PinnedToIp);
    });
  });

  it("deliveries through the pool to the same host and address share one connection", async () => {
    const pool = new Pool({ invalidSubscriptionHandler: null });
    try {
      await withPushService({}, async (server) => {
        for (let i = 0; i < 2; i++) await deliverTo(server, { connection: pool.connection });

        expect(server.requests.length).toBe(2);
        expect(server.connections).toBe(1);
      });
    } finally {
      await pool.shutdown();
    }
  });

  it("a pooled delivery checks the response like any other", async () => {
    const pool = new Pool({ invalidSubscriptionHandler: null });
    try {
      await withPushService({ status: "410 Gone" }, async (server) => {
        await expect(deliverTo(server, { connection: pool.connection })).rejects.toThrow(
          (WebPush as unknown as { ExpiredSubscription: new () => Error }).ExpiredSubscription,
        );
      });
    } finally {
      await pool.shutdown();
    }
  });

  it("pooled deliveries are pinned and ignore proxy env too", async () => {
    const host = (URI.parse(ENDPOINT) as { host: string }).host;
    await withProxyEnv(async () => {
      expectOpens((h) => h === host || h === "proxy.internal");

      await expect(
        payloadSend({
          message: "",
          endpoint: ENDPOINT,
          endpointIp: WEB_PUSH_PUBLIC_TEST_IP,
          p256dh: "",
          auth: "",
          vapid: {},
          connection: new Connections(),
          urgency: "high",
        }),
      ).rejects.toThrow(PinnedToIp);
    });
  });

  it("nothing is sent without a resolved endpoint IP", async () => {
    const open = vi.spyOn(TCPSocket, "open");

    const error = await payloadSend({
      message: "",
      endpoint: ENDPOINT,
      p256dh: "",
      auth: "",
      vapid: {},
      urgency: "high",
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ArgumentError);
    expect((error as Error).message).toBe(
      "Push deliveries must be pinned to a resolved endpoint IP",
    );
    expect(open).not.toHaveBeenCalled();
  });
});
