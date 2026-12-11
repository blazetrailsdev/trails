import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Miniflare } from "miniflare";
import { localSignaling as start } from "../signaling/local.ts";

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
  const claim = (on: Miniflare, share = "share-0001", headers = HOST) =>
    on.dispatchFetch(`http://share.test/shares/${share}`, { method: "PUT", headers });

  it("relays one offer and one answer per guest, and forgets each once read", async () => {
    expect((await claim(mf)).status).toBe(204);
    expect((await mf.dispatchFetch(at("offers"), { headers: HOST })).status).toBe(204);
    await put(mf, at("offers/guest-0001"), "offer 1");
    await put(mf, at("offers/guest-0002"), "offer 2");
    expect(await (await mf.dispatchFetch(at("offers"), { headers: HOST })).json()).toEqual({
      guest: "guest-0001",
      sdp: "offer 1",
    });
    expect(await (await mf.dispatchFetch(at("offers"), { headers: HOST })).json()).toEqual({
      guest: "guest-0002",
      sdp: "offer 2",
    });
    expect((await mf.dispatchFetch(at("offers"), { headers: HOST })).status).toBe(204);

    expect((await mf.dispatchFetch(at("answers/guest-0001"))).status).toBe(204);
    await put(mf, at("answers/guest-0001"), "answer 1", HOST);
    expect((await mf.dispatchFetch(at("answers/guest-0002"))).status).toBe(204);
    const answer = await mf.dispatchFetch(at("answers/guest-0001"));
    expect(await answer.json()).toEqual({ guest: "guest-0001", sdp: "answer 1" });
    expect((await mf.dispatchFetch(at("answers/guest-0001"))).status).toBe(204);
  });

  it("lets only the host's token read offers and write answers", async () => {
    await claim(mf);
    expect((await claim(mf, "share-0001", { "x-share-host": "guest-token-01" })).status).toBe(403);
    await put(mf, at("offers/guest-0004"), "offer");
    expect((await mf.dispatchFetch(at("offers"))).status).toBe(403);
    expect((await put(mf, at("answers/guest-0004"), "fake")).status).toBe(403);
    expect((await mf.dispatchFetch(at("offers"), { headers: HOST })).status).toBe(200);
  });

  it("reads a named guest's answer by its whole id", async () => {
    await claim(mf);
    await put(mf, at("answers/guest-0005-long"), "answer", HOST);
    expect((await mf.dispatchFetch(at("answers/guest-0005"))).status).toBe(204);
    expect((await mf.dispatchFetch(at("answers/guest-0005-long"))).status).toBe(200);
  });

  it("keeps each share's slots apart and refuses malformed ids", async () => {
    await claim(mf);
    await claim(mf, "share-0002");
    await put(mf, at("offers/guest-0003"), "offer");
    const other = await mf.dispatchFetch(at("offers", "share-0002"), { headers: HOST });
    expect(other.status).toBe(204);
    expect((await mf.dispatchFetch("http://share.test/shares/x/offers")).status).toBe(404);
    expect((await mf.dispatchFetch(at("offers/../x"), { method: "PUT" })).status).toBe(404);
    expect((await mf.dispatchFetch(at("answers"), { headers: HOST })).status).toBe(404);
  });

  it("forgets an unread offer or answer after its TTL", async () => {
    await claim(expiring);
    await put(expiring, at("offers/guest-0001"), "offer");
    await put(expiring, at("answers/guest-0001"), "answer", HOST);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await claim(expiring, "share-0001", { "x-share-host": "other-token-01" })).status).toBe(
      403,
    );
    await claim(expiring);
    expect((await expiring.dispatchFetch(at("offers"), { headers: HOST })).status).toBe(204);
    expect((await expiring.dispatchFetch(at("answers/guest-0001"))).status).toBe(204);
  });

  it("answers Cloudflare STUN without a TURN key, only for a claimed share", async () => {
    expect((await mf.dispatchFetch(at("ice", "share-0009"))).status).toBe(404);
    await claim(mf);
    expect(await (await mf.dispatchFetch(at("ice"))).json()).toEqual({
      iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
    });
  });
});
