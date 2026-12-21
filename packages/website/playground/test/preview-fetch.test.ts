import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const respond = (url: string, redirected = false) =>
  Object.defineProperties(new Response("ok"), {
    url: { value: url },
    redirected: { value: redirected, configurable: true },
  });

describe("preview fetch", () => {
  let native: ReturnType<typeof vi.fn>;
  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("location", { href: "http://localhost/preview/t/session/new" });
    native = vi.fn();
    vi.stubGlobal("fetch", native);
    await import("../../../browser-runtime/lib/preview-fetch.ts");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("marks a response whose final URL differs as redirected", async () => {
    native.mockResolvedValue(respond("http://localhost/preview/t/rooms/1"));
    expect((await fetch("/preview/t/session", { method: "POST" })).redirected).toBe(true);
  });

  it("leaves a response at the requested URL unredirected", async () => {
    native.mockResolvedValue(respond("http://localhost/preview/t/rooms/1"));
    expect((await fetch("/preview/t/rooms/1#top")).redirected).toBe(false);
  });

  it("leaves a manual-redirect fetch alone", async () => {
    native.mockResolvedValue(respond("http://localhost/preview/t/rooms/1"));
    expect((await fetch("/preview/t/", { redirect: "manual" })).redirected).toBe(false);
  });
});
