import { afterEach, beforeEach, describe, it } from "vitest";
import { MemoryStore, setTrailsRoot, trailsRoot } from "@blazetrails/activesupport";
import { assert } from "@blazetrails/activesupport/testing/assertions";
import {
  assertEventReported,
  assertNoEventReported,
  withDebugEventReporting,
} from "@blazetrails/activesupport/testing/event-reporter-assertions";
import { ActionController } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat";

import { FIXTURE_LOAD_PATH } from "../support/abstract-unit.js";
import { Base } from "../../lib/base.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { Template } from "../../lib/template.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import { Customer, GoodCustomer } from "../support/fake-models.js";

type Reported = Awaited<ReturnType<typeof assertEventReported>>;

function stubRoot(block: () => Promise<void>): Promise<void> {
  const was = trailsRoot();
  setTrailsRoot(File.expandPath(FIXTURE_LOAD_PATH));
  return block().finally(() => setTrailsRoot(was));
}

describe("StructuredEventSubscriberTest", () => {
  let view: Base;
  let viewPathsWas: unknown;
  let definedRoot: boolean;

  beforeEach(() => {
    Template.registerTemplateHandler("tse", new TSE());
    viewPathsWas = ActionController.Base.viewPaths();
    ActionController.Base.viewPaths(FIXTURE_LOAD_PATH);

    LookupContext.DetailsKey.clear();

    const viewPaths = ActionController.Base.viewPaths();

    const lookupContext = new LookupContext(viewPaths, {}, ["test"]);
    view = Base.withEmptyTemplateCache().withContext(lookupContext);

    definedRoot = trailsRoot() == null;
    if (definedRoot) setTrailsRoot("defined_root");
  });

  afterEach(() => {
    ActionController.Base.viewPaths()
      .toAry()
      .map((p) => p.clearCache!());

    if (definedRoot) setTrailsRoot(null);
    ActionController.Base.viewPaths(viewPathsWas as never);
  });

  function setCacheController(): void {
    const controller = new ActionController.Base() as InstanceType<typeof ActionController.Base> & {
      performCaching: boolean;
    };
    controller.performCaching = true;
    controller.cacheStore = new MemoryStore();
    view.controller = controller;
  }

  function setViewCacheDependencies(): void {
    const host = view as unknown as Record<string, unknown>;
    host.viewCacheDependencies = () => [];
    host.combinedFragmentCacheKey = () => "ahoy_2 `controller` dependency";
  }

  it("render template", () =>
    stubRoot(async () => {
      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_start",
          { payload: { identifier: "test/hello_world.tse", layout: null } },
          async () => {
            const event = await assertEventReported(
              "action_view.render_template",
              { payload: { identifier: "test/hello_world.tse", layout: null } },
              () => view.render({ template: "test/hello_world" }),
            );

            assert((event!.payload as Record<string, number>).gcMs >= 0);
            assert((event!.payload as Record<string, number>).durationMs >= 0);
          },
        );
      });
    }));

  it("render template with layout", () =>
    stubRoot(async () => {
      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_start",
          { payload: { identifier: "test/hello_world.tse", layout: "layouts/yield" } },
          async () => {
            const event = await assertEventReported(
              "action_view.render_template",
              { payload: { identifier: "test/hello_world.tse", layout: "layouts/yield" } },
              () => view.render({ template: "test/hello_world", layout: "layouts/yield" }),
            );

            assert((event!.payload as Record<string, number>).gcMs >= 0);
            assert((event!.payload as Record<string, number>).durationMs >= 0);
          },
        );
      });
    }));

  it("render file template", () =>
    stubRoot(async () => {
      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_start",
          { payload: { identifier: "test/hello_world.tse", layout: null } },
          async () => {
            const event = await assertEventReported(
              "action_view.render_template",
              { payload: { identifier: "test/hello_world.tse", layout: null } },
              () => view.render({ file: `${FIXTURE_LOAD_PATH}/test/hello_world.tse` }),
            );

            assert((event!.payload as Record<string, number>).gcMs >= 0);
            assert((event!.payload as Record<string, number>).durationMs >= 0);
          },
        );
      });
    }));

  it("render text template", () =>
    stubRoot(async () => {
      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_start",
          { payload: { identifier: "text template", layout: null } },
          async () => {
            const event = await assertEventReported(
              "action_view.render_template",
              { payload: { identifier: "text template", layout: null } },
              () => view.render({ plain: "TEXT" }),
            );

            assert((event!.payload as Record<string, number>).gcMs >= 0);
            assert((event!.payload as Record<string, number>).durationMs >= 0);
          },
        );
      });
    }));

  it("render inline template", () =>
    stubRoot(async () => {
      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_start",
          { payload: { identifier: "inline template", layout: null } },
          async () => {
            const event = await assertEventReported(
              "action_view.render_template",
              { payload: { identifier: "inline template", layout: null } },
              () => view.render({ inline: "<%= 'TEXT' %>" }),
            );

            assert((event!.payload as Record<string, number>).gcMs >= 0);
            assert((event!.payload as Record<string, number>).durationMs >= 0);
          },
        );
      });
    }));

  it("render partial with implicit path", () =>
    stubRoot(async () => {
      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "customers/_customer.html.tse", layout: null, cacheHit: null } },
          () => view.render(new Customer("david"), { greeting: "hi" }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render partial with cache is missed", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null, cacheHit: "miss" } },
          () =>
            view.render({
              partial: "test/cached_customer",
              locals: { cached_customer: new Customer("david") },
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render partial with cache is hit", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await view.render({
        partial: "test/cached_customer",
        locals: { cached_customer: new Customer("david") },
      });

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null, cacheHit: "hit" } },
          () =>
            view.render({
              partial: "test/cached_customer",
              locals: { cached_customer: new Customer("david") },
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render partial as layout", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "layouts/_yield_only.tse", layout: null } },
          () => view.render({ layout: "layouts/yield_only" }, {}, () => "hello"),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render partial with layout", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_partial.html.tse", layout: "layouts/_yield_only" } },
          () => view.render({ partial: "partial", layout: "layouts/yield_only" }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render uncached outer partial with inner cached partial wont mix cache hits or misses", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        let event: Reported;
        event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null } },
          () =>
            view.render({
              partial: "test/nested_cached_customer",
              locals: { cached_customer: new Customer("Stan") },
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);

        event = await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null, cacheHit: "hit" } },
          () =>
            view.render({
              partial: "test/nested_cached_customer",
              locals: { cached_customer: new Customer("Stan") },
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render cached outer partial with cached inner partial", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null } },
          async () => {
            await assertEventReported(
              "action_view.render_partial",
              {
                payload: {
                  identifier: "test/_cached_nested_cached_customer.tse",
                  layout: null,
                  cacheHit: "miss",
                },
              },
              () =>
                view.render({
                  partial: "test/cached_nested_cached_customer",
                  locals: { cached_customer: new Customer("Stan") },
                }),
            );
          },
        );

        await assertNoEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null } },
          async () => {
            await assertEventReported(
              "action_view.render_partial",
              {
                payload: {
                  identifier: "test/_cached_nested_cached_customer.tse",
                  layout: null,
                  cacheHit: "hit",
                },
              },
              () =>
                view.render({
                  partial: "test/cached_nested_cached_customer",
                  locals: { cached_customer: new Customer("Stan") },
                }),
            );
          },
        );
      });
    }));

  it("render partial with cache hit and missed", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null, cacheHit: "miss" } },
          () =>
            view.render({
              partial: "test/cached_customer",
              locals: { cached_customer: new Customer("david") },
            }),
        );
        await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null, cacheHit: "hit" } },
          () =>
            view.render({
              partial: "test/cached_customer",
              locals: { cached_customer: new Customer("david") },
            }),
        );

        await assertEventReported(
          "action_view.render_partial",
          { payload: { identifier: "test/_cached_customer.tse", layout: null, cacheHit: "miss" } },
          () =>
            view.render({
              partial: "test/cached_customer",
              locals: { cached_customer: new Customer("Stan") },
            }),
        );
      });
    }));

  it("render collection template", () =>
    stubRoot(async () => {
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_collection",
          {
            payload: { identifier: "test/_customer.tse", layout: null, cacheHits: null, count: 2 },
          },
          () =>
            view.render({
              partial: "test/customer",
              collection: [new Customer("david"), new Customer("mary")],
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render collection template with layout", () =>
    stubRoot(async () => {
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_collection",
          {
            payload: {
              identifier: "test/_customer.tse",
              layout: "layouts/_yield_only",
              cacheHits: null,
              count: 2,
            },
          },
          () =>
            view.render({
              partial: "test/customer",
              layout: "layouts/yield_only",
              collection: [new Customer("david"), new Customer("mary")],
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render collection with implicit path", () =>
    stubRoot(async () => {
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_collection",
          {
            payload: {
              identifier: "customers/_customer.html.tse",
              layout: null,
              cacheHits: null,
              count: 2,
            },
          },
          () => view.render([new Customer("david"), new Customer("mary")], { greeting: "hi" }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render collection template without path", () =>
    stubRoot(async () => {
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_collection",
          { payload: { identifier: "templates", layout: null, cacheHits: null, count: 2 } },
          () => view.render([new GoodCustomer("david"), new Customer("mary")], { greeting: "hi" }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));

  it("render collection with cached set", () =>
    stubRoot(async () => {
      setViewCacheDependencies();
      setCacheController();

      await withDebugEventReporting(async () => {
        const event = await assertEventReported(
          "action_view.render_collection",
          {
            payload: {
              identifier: "customers/_customer.html.tse",
              layout: null,
              cacheHits: 0,
              count: 2,
            },
          },
          () =>
            view.render({
              partial: "customers/customer",
              collection: [new Customer("david"), new Customer("mary")],
              cached: true,
              locals: { greeting: "hi" },
            }),
        );

        assert((event!.payload as Record<string, number>).gcMs >= 0);
        assert((event!.payload as Record<string, number>).durationMs >= 0);
      });
    }));
});
