import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Miniflare } from "miniflare";
import { localSignaling as start } from "../signaling/local.ts";
import worker, { Share } from "../signaling/worker.ts";

const HOST = { "x-share-host": "host-token-0001" };

describe("share signaling", () => {
  let mf: Miniflare;
  let expiring: Miniflare;
  beforeAll(async () => {
    [mf, expiring] = await Promise.all([start(60_000), start(300)]);
  });
  afterAll(async () => {
    await Promise.all([mf?.dispose(), expiring?.dispose()]);
  });
  const at = (path: string, share = "share-0001") => `http://share.test/shares/${share}/${path}`;
  const put = (on: Miniflare, url: string, body: string, headers = {}) =>
    on.dispatchFetch(url, { method: "PUT", body, headers });
  const get = async (on: Miniflare, url: string, headers = {}) => {
    const response = await on.dispatchFetch(url, { headers });
    return response.status === 200 ? response.json() : response.status;
  };
  const claim = (on: Miniflare, share = "share-0001", headers = HOST) =>
    on.dispatchFetch(`http://share.test/shares/${share}`, { method: "PUT", headers });

  it("relays one offer and one answer per guest, and forgets each once read", async () => {
    expect((await claim(mf)).status).toBe(204);
    expect(await get(mf, at("offers"), HOST)).toBe(204);
    await put(mf, at("offers/guest-0001"), "offer 1");
    await put(mf, at("offers/guest-0002"), "offer 2");
    expect(await get(mf, at("offers"), HOST)).toEqual({ guest: "guest-0001", sdp: "offer 1" });
    expect(await get(mf, at("offers"), HOST)).toEqual({ guest: "guest-0002", sdp: "offer 2" });
    expect(await get(mf, at("offers"), HOST)).toBe(204);

    expect(await get(mf, at("answers/guest-0001"))).toBe(204);
    await put(mf, at("answers/guest-0001"), "answer 1", HOST);
    expect(await get(mf, at("answers/guest-0002"))).toBe(204);
    expect(await get(mf, at("answers/guest-0001"))).toEqual({
      guest: "guest-0001",
      sdp: "answer 1",
    });
    expect(await get(mf, at("answers/guest-0001"))).toBe(204);
    await put(mf, at("answers/guest-0005-long"), "answer", HOST);
    expect(await get(mf, at("answers/guest-0005"))).toBe(204);
    expect(await get(mf, at("answers/guest-0005-long"))).toMatchObject({ sdp: "answer" });
  });

  it("lets only the host's token read offers and write answers", async () => {
    await claim(mf);
    expect((await claim(mf, "share-0001", { "x-share-host": "guest-token-01" })).status).toBe(403);
    await put(mf, at("offers/guest-0004"), "offer");
    expect(await get(mf, at("offers"))).toBe(403);
    expect((await put(mf, at("answers/guest-0004"), "fake")).status).toBe(403);
    expect(await get(mf, at("offers"), HOST)).toEqual({ guest: "guest-0004", sdp: "offer" });
  });

  it("keeps each share's slots apart and refuses malformed ids", async () => {
    await claim(mf);
    await claim(mf, "share-0002");
    await put(mf, at("offers/guest-0003"), "offer");
    expect(await get(mf, at("offers", "share-0002"), HOST)).toBe(204);
    expect(await get(mf, "http://share.test/shares/x/offers")).toBe(404);
    expect((await mf.dispatchFetch(at("offers/../x"), { method: "PUT" })).status).toBe(404);
    expect(await get(mf, at("answers"), HOST)).toBe(404);
  });

  it("forgets an unread offer or answer after its TTL", async () => {
    await claim(expiring);
    await put(expiring, at("offers/guest-0001"), "offer");
    await put(expiring, at("answers/guest-0001"), "answer", HOST);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const other = { "x-share-host": "other-token-01" };
    expect((await claim(expiring, "share-0001", other)).status).toBe(403);
    await claim(expiring);
    expect(await get(expiring, at("offers"), HOST)).toBe(204);
    expect(await get(expiring, at("answers/guest-0001"))).toBe(204);
  });

  it("deletes an abandoned slot on the alarm after the first alarm has run", async () => {
    const kv = new Map<string, unknown>();
    let alarm: number | null = null;
    const storage = {
      get: async (k: string) => kv.get(k),
      put: async (k: string, v: unknown) => void kv.set(k, v),
      delete: async (k: string) => kv.delete(k),
      list: async ({ prefix }: { prefix: string }) =>
        new Map([...kv].filter(([k]) => k.startsWith(prefix))),
      setAlarm: async (at: number) => void (alarm = at),
      getAlarm: async () => alarm,
    };
    const share = new Share({ storage }, { SHARE_TTL_MS: "1000" } as never);
    const request = (path: string, init: RequestInit = {}) =>
      share.fetch(new Request(`http://share.test/shares/share-0003${path}`, init));
    await request("", { method: "PUT", headers: HOST });
    alarm = null;
    await share.alarm();
    await request("/answers/guest-0006", { method: "PUT", headers: HOST, body: "answer" });
    expect(alarm).not.toBeNull();
    expect(alarm).toBeLessThanOrEqual(Date.now() + 1000);

    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 365 * 24 * 60 * 60_000);
    try {
      await share.alarm();
      expect([...kv.keys()]).toEqual(["host"]);
      const other = { "x-share-host": "other-token-01" };
      expect((await request("", { method: "PUT", headers: other })).status).toBe(403);
    } finally {
      now.mockRestore();
    }
  });

  it("answers Cloudflare STUN without a TURN key, only for a claimed share", async () => {
    expect(await get(mf, at("ice", "share-0009"))).toBe(404);
    await claim(mf);
    expect(await get(mf, at("ice"))).toEqual({
      iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
    });
  });

  it("admits the listed origins and each share's origin under a wildcard entry", async () => {
    const env = { ALLOWED_ORIGINS: "https://play.test, https://*.share.test" } as never;
    const status = async (origin?: string) => {
      const headers: Record<string, string> = origin ? { origin } : {};
      const request = new Request("https://signal.test/shares/x", { method: "OPTIONS", headers });
      return (await worker.fetch(request, env)).status;
    };
    expect(await status("https://play.test")).toBe(204);
    expect(await status("https://share-0001.share.test")).toBe(204);
    for (const origin of [
      undefined,
      "https://share.test",
      "https://.share.test",
      "https://a.b.share.test",
      "https://evil-share.test",
      "http://share-0001.share.test",
      "https://share-0001.share.test.evil.test",
      "https://share-0001.share.test:8443",
    ]) {
      expect(await status(origin), origin).toBe(403);
    }
  });

  it("serves the playground build on each share's origin, and nothing else of its site", async () => {
    const upstream = vi.fn(async (_: URL) => new Response("build"));
    vi.stubGlobal("fetch", upstream);
    try {
      const env = {
        SHARE_DOMAIN: "share.test",
        PLAYGROUND_URL: "https://play.test/playground/",
      } as never;
      const at = (path: string, method = "GET") =>
        worker.fetch(new Request(`https://share-0001.share.test${path}`, { method }), env);
      expect(await (await at("/playground/share.html?share=1")).text()).toBe("build");
      expect(String(upstream.mock.calls[0][0])).toBe(
        "https://play.test/playground/share.html?share=1",
      );
      for (const path of ["/", "/docs/", "//evil.test/playground/", "/playground/%2e%2e/docs/"]) {
        expect((await at(path)).status, path).toBe(404);
      }
      expect((await at("/playground/share.html", "POST")).status).toBe(405);
      expect(upstream).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
