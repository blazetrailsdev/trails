import type { Json } from "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { InertiaRails, SSRError } from "../../lib/index.js";
import { stubSsrSuccess } from "../support/ssr.js";
import { integrationSession } from "../test-helper.js";
import { withInertiaConfig } from "../support/helper-module.js";
import { MemoryStore, Notifications } from "@blazetrails/activesupport";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { HTTP } from "@blazetrails/ruby-compat/net/http";

describe("inertia instrumentation", () => {
  async function collectEvents(name: string, block: () => unknown) {
    const events: Json[] = [];
    const subscription = Notifications.subscribe(name, (event) =>
      events.push(event as unknown as Json),
    );
    try {
      await block();
      return events;
    } finally {
      Notifications.unsubscribe(subscription);
    }
  }

  describe("render.inertia_rails", () => {
    it("instruments full page loads", async () => {
      const t = integrationSession();

      const events = await collectEvents(
        "render.inertia_rails",
        async () => await t.get(t.propsPath()),
      );
      expect(events.length).toBe(1);
      expect(events[0].payload).toInclude({
        component: "TestComponent",
        partial: false,
        ssr: false,
      });
    });

    it("instruments inertia requests", async () => {
      const t = integrationSession();

      const events = await collectEvents(
        "render.inertia_rails",
        async () => await t.get(t.propsPath(), { headers: { "X-Inertia": true } }),
      );
      expect(events.length).toBe(1);
      expect(events[0].payload).toInclude({
        component: "TestComponent",
        partial: false,
        ssr: false,
      });
    });

    it("marks partial reloads", async () => {
      const t = integrationSession();

      const events = await collectEvents(
        "render.inertia_rails",
        async () =>
          await t.get(t.propsPath(), {
            headers: {
              "X-Inertia": true,
              "X-Inertia-Partial-Component": "TestComponent",
              "X-Inertia-Partial-Data": "sport",
            },
          }),
      );
      expect(events[0].payload).toInclude({ component: "TestComponent", partial: true });
    });
  });

  describe("resolve_props.inertia_rails", () => {
    it("instruments prop resolution once per render", async () => {
      const t = integrationSession();

      const events = await collectEvents(
        "resolve_props.inertia_rails",
        async () => await t.get(t.propsPath()),
      );
      expect(events.length).toBe(1);
      expect(events[0].payload).toInclude({ component: "TestComponent", partial: false });
    });
  });

  describe("ssr.inertia_rails", () => {
    withInertiaConfig({ ssrEnabled: true, ssrUrl: "http://localhost:13714", version: "1.0" });
    describe("with a successful ssr response", () => {
      it("instruments the ssr http call", async () => {
        const t = integrationSession();
        stubSsrSuccess({ body: "<div>SSR</div>", head: ["<title>SSR</title>"] });
        const events = await collectEvents(
          "ssr.inertia_rails",
          async () => await t.get(t.propsPath()),
        );
        expect(events.length).toBe(1);
        expect(events[0].payload).toInclude({
          url: "http://localhost:13714/render",
          component: "TestComponent",
        });
      });

      it("marks the render event as ssr", async () => {
        const t = integrationSession();
        stubSsrSuccess({ body: "<div>SSR</div>", head: ["<title>SSR</title>"] });
        const events = await collectEvents(
          "render.inertia_rails",
          async () => await t.get(t.propsPath()),
        );
        expect(events[0].payload).toInclude({ ssr: true });
      });

      describe("with ssr_cache enabled", () => {
        withInertiaConfig({ ssrCache: true });
        it("does not instrument cache hits", async () => {
          const t = integrationSession();
          stubSsrSuccess({
            body: "<div>SSR</div>",
            head: ["<title>SSR</title>"],
          });
          const memoryStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
          const events = await collectEvents("ssr.inertia_rails", async () => {
            await t.get(t.propsPath());
            return await t.get(t.propsPath());
          });
          expect(events.length).toBe(1);
        });
      });
    });

    describe("with a failing ssr call", () => {
      it("records the exception on the event and falls back to CSR", async () => {
        const t = integrationSession();
        vi.spyOn(HTTP, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        let ssrEvents: Json[] | null = null;
        const renderEvents = await collectEvents("render.inertia_rails", async () => {
          ssrEvents = await collectEvents(
            "ssr.inertia_rails",
            async () => await t.get(t.propsPath()),
          );
        });
        expect(ssrEvents!.length).toBe(1);
        expect(ssrEvents![0].payload.exception_object).toBeInstanceOf(SSRError);
        expect(ssrEvents![0].payload.exception_object.cause).toBeInstanceOf(Errno.ECONNREFUSED);
        expect(renderEvents[0].payload).toInclude({ ssr: false });
      });
    });
  });
});
