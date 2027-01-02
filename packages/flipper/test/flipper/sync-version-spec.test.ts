import { JSON } from "@blazetrails/ruby-compat/json";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Adapter } from "../../lib/adapter.js";
import type { DualWrite } from "../../lib/adapters/dual-write.js";
import { Http } from "../../lib/adapters/http.js";
import { Poll } from "../../lib/adapters/poll.js";
import { Synchronizer } from "../../lib/adapters/sync/synchronizer.js";
import { Configuration } from "../../lib/cloud/configuration.js";
import { Flipper } from "../../lib/flipper.js";
import { type StubbedResponse, stubRequest } from "../support/webmock.js";

const { Memory } = Flipper.Adapters;

type Response = [enabled: boolean, version: number | null];

describe("Sync version guard", () => {
  const url = "https://www.flippercloud.io/adapter";

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const body = (enabled: boolean) =>
    JSON.generate({
      features: [{ key: "search", gates: [{ key: "boolean", value: enabled }] }],
    });

  function respondWith(...responses: [Response, ...Response[]]): void {
    stubRequest(
      "GET",
      new RegExp(`^${regexpEscape(url)}/features\\?`),
      ...(responses.map(([enabled, version]) => {
        const headers: Record<string, string> =
          version != null ? { "flipper-sync-version": `${version}` } : {};
        return { status: 200, body: body(enabled), headers };
      }) as [StubbedResponse, ...StubbedResponse[]]),
    );
  }

  const httpAdapter = (token = "asdf") =>
    new Http({ url, headers: { "flipper-cloud-token": token } });

  const newPoller = () =>
    new Flipper.Poller({
      remoteAdapter: httpAdapter(),
      startAutomatically: false,
      shutdownAutomatically: false,
    });

  const isEnabled = async (adapter: Adapter) =>
    (await adapter.get(new Flipper.Feature("search", adapter))).boolean === "true";

  describe("poll", () => {
    it("keeps newer flags when a later poll returns an older version", async () => {
      respondWith([true, 10], [false, 8]);
      const poller = newPoller();
      const local = new Memory();
      const poll = new Poll(poller, local);
      vi.spyOn(poller, "start").mockResolvedValue();

      expect(await isEnabled(poll)).toBe(true);

      await poller.sync();
      expect(await isEnabled(poller.adapter)).toBe(true);
      expect(await isEnabled(poll)).toBe(true);
      expect(await isEnabled(local)).toBe(true);
    });

    it("applies an older version from a different environment", async () => {
      respondWith([true, 10]);
      const local = new Memory();
      await new Synchronizer(local, httpAdapter("prod")).call();
      expect(await isEnabled(local)).toBe(true);

      respondWith([false, 3]);
      await new Synchronizer(local, httpAdapter("staging")).call();
      expect(await isEnabled(local)).toBe(false);
    });

    it("behaves like before when responses have no version header", async () => {
      respondWith([true, null], [false, null]);
      const poller = newPoller();
      const local = new Memory();
      const poll = new Poll(poller, local);
      vi.spyOn(poller, "start").mockResolvedValue();

      expect(await isEnabled(poll)).toBe(true);
      await poller.sync();
      expect(await isEnabled(poll)).toBe(false);
    });
  });

  describe("shared local adapter", () => {
    it("does not let a process with an older version overwrite newer flags", async () => {
      const shared = new Memory();

      respondWith([true, 10]);
      const pollerA = newPoller();
      vi.spyOn(pollerA, "start").mockResolvedValue();
      const pollA = new Poll(pollerA, shared);
      expect(await isEnabled(pollA)).toBe(true);

      respondWith([false, 8]);
      const pollerB = newPoller();
      vi.spyOn(pollerB, "start").mockResolvedValue();
      await pollerB.sync();
      const pollB = new Poll(pollerB, shared);

      expect(await isEnabled(pollerB.adapter)).toBe(false);
      expect(await isEnabled(pollB)).toBe(true);
      expect(await isEnabled(shared)).toBe(true);
    });
  });

  describe("webhook", () => {
    it("keeps webhook flags when a backup poll returns an older version", async () => {
      vi.spyOn(Flipper.Poller.prototype, "start").mockResolvedValue();
      const configuration = new Configuration({
        token: "asdf",
        url,
        syncSecret: "secret",
        telemetryEnabled: false,
      });

      respondWith([false, 5]);
      const adapter = configuration.adapter() as DualWrite;
      expect(await isEnabled(adapter)).toBe(false);

      respondWith([true, 10]);
      await configuration.sync({ cacheBust: true });
      expect(await isEnabled(adapter)).toBe(true);

      const poller = (adapter.local as Poll).poller;
      respondWith([false, 8]);
      await poller.sync();
      expect(await isEnabled(adapter)).toBe(true);

      respondWith([false, 11]);
      await poller.sync();
      expect(await isEnabled(adapter)).toBe(false);
    });

    it("keeps newer flags when a later sync returns an older version", async () => {
      const configuration = new Configuration({ token: "asdf", url, telemetryEnabled: false });

      respondWith([true, 10]);
      await configuration.sync({ cacheBust: true });
      expect(await isEnabled(configuration.localAdapter)).toBe(true);

      respondWith([false, 8]);
      await configuration.sync({ cacheBust: true });
      expect(await isEnabled(configuration.localAdapter)).toBe(true);

      respondWith([false, 11]);
      await configuration.sync({ cacheBust: true });
      expect(await isEnabled(configuration.localAdapter)).toBe(false);
    });
  });
});
