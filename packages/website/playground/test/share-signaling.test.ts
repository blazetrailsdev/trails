import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import { Miniflare } from "miniflare";

const source = new URL("../signaling/worker.ts", import.meta.url);

async function start(ttl: number): Promise<Miniflare> {
  const { code } = await transform(await readFile(source, "utf8"), { loader: "ts" });
  return new Miniflare({
    workers: [
      {
        config: {
          name: "signaling",
          compatibilityDate: "2026-11-01",
          manifest: {
            mainModule: "worker.js",
            modules: { "worker.js": { type: "esm", contents: code } },
          },
          env: {
            SHARES: { type: "durable-object", worker: "signaling", exportName: "Share" },
            SHARE_TTL_MS: { type: "text", value: String(ttl) },
          },
          exports: { Share: { type: "durable-object", storage: "sqlite" } },
        },
      },
    ],
  });
}

describe("share signaling", () => {
  let mf: Miniflare;
  let expiring: Miniflare;
  beforeAll(async () => {
    [mf, expiring] = await Promise.all([start(60_000), start(200)]);
  });
  afterAll(async () => {
    await Promise.all([mf?.dispose(), expiring?.dispose()]);
  });
  const at = (path: string) => `http://share.test/shares/share-0001/${path}`;

  it("relays one offer and one answer per guest, and forgets each once read", async () => {
    expect((await mf.dispatchFetch(at("offers"))).status).toBe(204);
    await mf.dispatchFetch(at("offers/guest-0001"), { method: "PUT", body: "offer 1" });
    await mf.dispatchFetch(at("offers/guest-0002"), { method: "PUT", body: "offer 2" });
    expect(await (await mf.dispatchFetch(at("offers"))).json()).toEqual({
      guest: "guest-0001",
      sdp: "offer 1",
    });
    expect(await (await mf.dispatchFetch(at("offers"))).json()).toEqual({
      guest: "guest-0002",
      sdp: "offer 2",
    });
    expect((await mf.dispatchFetch(at("offers"))).status).toBe(204);

    expect((await mf.dispatchFetch(at("answers/guest-0001"))).status).toBe(204);
    await mf.dispatchFetch(at("answers/guest-0001"), { method: "PUT", body: "answer 1" });
    expect((await mf.dispatchFetch(at("answers/guest-0002"))).status).toBe(204);
    const answer = await mf.dispatchFetch(at("answers/guest-0001"));
    expect(answer.headers.get("access-control-allow-origin")).toBe("*");
    expect(await answer.json()).toEqual({ guest: "guest-0001", sdp: "answer 1" });
    expect((await mf.dispatchFetch(at("answers/guest-0001"))).status).toBe(204);
  });

  it("keeps each share's slots apart and refuses malformed ids", async () => {
    await mf.dispatchFetch(at("offers/guest-0003"), { method: "PUT", body: "offer" });
    expect((await mf.dispatchFetch("http://share.test/shares/share-0002/offers")).status).toBe(204);
    expect((await mf.dispatchFetch("http://share.test/shares/x/offers")).status).toBe(404);
    expect((await mf.dispatchFetch(at("offers/../x"), { method: "PUT" })).status).toBe(404);
    expect((await mf.dispatchFetch(at("answers"))).status).toBe(404);
    expect((await mf.dispatchFetch(at("offers"))).status).toBe(200);
  });

  it("forgets an unread offer or answer after its TTL", async () => {
    await expiring.dispatchFetch(at("offers/guest-0001"), { method: "PUT", body: "offer" });
    await expiring.dispatchFetch(at("answers/guest-0001"), { method: "PUT", body: "answer" });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect((await expiring.dispatchFetch(at("offers"))).status).toBe(204);
    expect((await expiring.dispatchFetch(at("answers/guest-0001"))).status).toBe(204);
  });

  it("answers Cloudflare STUN without a TURN key", async () => {
    expect(await (await mf.dispatchFetch("http://share.test/ice")).json()).toEqual({
      iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] }],
    });
  });
});
