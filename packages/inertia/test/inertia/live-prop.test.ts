import type { Json } from "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { InertiaRails, LiveStream, PropEvaluator, PropsResolver } from "../../lib/index.js";
import { seconds } from "@blazetrails/activesupport";
import { MemoryStore } from "@blazetrails/activesupport";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

describe("Live props", () => {
  async function resolve(
    props: Record<string, unknown>,
    { visit = {} }: { visit?: Record<string, unknown> } = {},
  ): Promise<Json> {
    const evaluator = new PropEvaluator({} as never);
    const [resolvedProps, metadata] = await new PropsResolver(props, {
      evaluator,
      visit,
    }).resolve();
    return { props: resolvedProps, ...metadata } as unknown as Json;
  }

  function resolvePartial(props: Record<string, unknown>, ...only: string[]) {
    return resolve(props, { visit: { component: true, only } });
  }

  function listener(name: string) {
    return { channel: { name: LiveStream.signed(name), type: "public" }, events: ["refresh"] };
  }

  describe("declaring", () => {
    it("accepts `live:` on defer, optional, once, and always", () => {
      [
        InertiaRails.defer({ live: "feed" }, () => 1),
        InertiaRails.optional({ live: "feed" }, () => 1),
        InertiaRails.once({ live: "feed" }, () => 1),
        InertiaRails.always({ live: "feed" }, () => 1),
      ].forEach((prop) => expect(prop.isLive()).toBeTruthy());
    });

    it("accepts `live:` on a cached prop, keeping it out of the cache options", async () => {
      const store = new MemoryStore();
      vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(store);
      vi.spyOn(store, "fetch");
      const page = await resolve({
        stats: InertiaRails.cache("stats", { live: "stats", throttle: 500 }, () => 1),
      });
      expect(page.liveProps.stats).toInclude({ throttle: 500 });
      expect(store.fetch).toHaveBeenCalledWith("inertia_rails/@2/stats", {}, expect.any(Function));
    });

    it("takes a throttle in milliseconds or as a duration", () => {
      expect(InertiaRails.live("feed", { throttle: 4000 }, () => 1).liveMetadata().throttle).toBe(
        4000,
      );
      expect(
        InertiaRails.defer({ live: "feed", throttle: seconds(1.5) }, () => 1).liveMetadata()
          .throttle,
      ).toBe(1500);
    });

    it("refuses a throttle without `live:`", () => {
      expect(() => {
        InertiaRails.defer({ throttle: 4000 }, () => 1);
      }).toThrow(/needs `live:`/);
    });

    it("refuses live updates on props that merge", () => {
      expect(() => {
        InertiaRails.merge({ live: "feed" }, () => []);
      }).toThrow(/merge props/);
      expect(() => {
        InertiaRails.defer({ merge: true, live: "feed" }, () => []);
      }).toThrow(/merge props/);
      expect(() => {
        InertiaRails.scroll(undefined, { live: "feed" }, () => []);
      }).toThrow(/merge props/);
    });
  });

  describe("liveProps on a full load", () => {
    it("lists each live prop with its listeners and throttle", async () => {
      const page = await resolve({
        guestbook: InertiaRails.live("exhibit", "guestbook", () => []),
        visitors: InertiaRails.live("exhibit", { throttle: 4000 }, () => 3),
        title: "Mona Lisa",
      });
      expect(page.props).toEqual({ guestbook: [], visitors: 3, title: "Mona Lisa" });
      expect(page.liveProps).toEqual({
        guestbook: { listeners: [listener("inertia:exhibit:guestbook")] },
        visitors: { listeners: [listener("inertia:exhibit")], throttle: 4000 },
      });
    });

    it("lists live props the response leaves out, so the page subscribes to them", async () => {
      const page = await resolve(
        {
          related: InertiaRails.defer({ live: "exhibit" }, () => {
            throw new RuntimeError("not evaluated");
          }),
          notes: InertiaRails.optional({ live: "exhibit" }, () => {
            throw new RuntimeError("not evaluated");
          }),
          plans: InertiaRails.once({ live: "plans" }, () => {
            throw new RuntimeError("not evaluated");
          }),
        },
        { visit: { exceptOnce: ["plans"] } },
      );
      expect(page.props).toBeEmpty();
      expect(Object.keys(page.liveProps)).toEqual(["related", "notes", "plans"]);
    });

    it("gives one listener per stream from `streams:`", async () => {
      const page = await resolve({
        alerts: InertiaRails.live({ streams: ["order", ["user", "alerts"]] }, () => []),
      });
      expect(page.liveProps.alerts.listeners).toEqual([
        listener("inertia:order"),
        listener("inertia:user:alerts"),
      ]);
    });

    it("keys nested live props by dot path", async () => {
      const page = await resolve({
        order: { total: InertiaRails.live("order", () => 120) },
        "stats.revenue": InertiaRails.live("stats", () => 5),
      });
      expect(page.props).toEqual({ order: { total: 120 }, stats: { revenue: 5 } });
      expect(Object.keys(page.liveProps)).toEqual(["order.total", "stats.revenue"]);
    });

    it("lists a live prop returned from a closure", async () => {
      const page = await resolve({ feed: () => InertiaRails.live("feed", () => [1]) });
      expect(page.props).toEqual({ feed: [1] });
      expect(Object.keys(page.liveProps)).toEqual(["feed"]);
    });

    it("omits the key when nothing is live", async () => {
      expect(await resolve({ title: "Mona Lisa" })).not.toHaveKey("liveProps");
    });
  });

  describe("liveProps on a partial reload", () => {
    it("lists the props the reload asks for and the always props it sends anyway", async () => {
      const props = {
        order: InertiaRails.live("order", () => "order"),
        stats: InertiaRails.live("order", () => "stats"),
        flash: InertiaRails.always({ live: "flash" }, () => "flash"),
      };
      const page = await resolvePartial(props, "order");
      expect(page.props).toEqual({ order: "order", flash: "flash" });
      expect(Object.keys(page.liveProps)).toEqual(["order", "flash"]);
    });

    it("lists an always prop the reload excepts, since it is sent anyway", async () => {
      const props = {
        order: InertiaRails.live("order", () => "order"),
        stats: InertiaRails.live("order", () => "stats"),
        flash: InertiaRails.always({ live: "flash" }, () => "flash"),
      };
      const page = await resolve(props, { visit: { component: true, except: ["flash", "stats"] } });
      expect(page.props).toEqual({ order: "order", flash: "flash" });
      expect(Object.keys(page.liveProps)).toEqual(["order", "flash"]);
    });

    it("lists a live prop that an always prop returns, since it is sent anyway", async () => {
      const auth = InertiaRails.always(() => ({ feed: InertiaRails.live("feed", () => "feed") }));
      const page = await resolvePartial({ order: "order", auth: auth }, "order");
      expect(page.props).toEqual({ order: "order", auth: { feed: "feed" } });
      expect(page.liveProps).toEqual({ "auth.feed": { listeners: [listener("inertia:feed")] } });
    });

    it("leaves out a rescued prop, so the client keeps its listeners", async () => {
      const page = await resolvePartial(
        {
          stats: InertiaRails.defer({ rescue: true, live: "stats" }, () => {
            throw new RuntimeError("boom");
          }),
        },
        "stats",
      );
      expect(page.rescuedProps).toEqual(["stats"]);
      expect(page).not.toHaveKey("liveProps");
    });
  });
});
