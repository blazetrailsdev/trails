import { hours } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { InertiaRails, OnceProp } from "@blazetrails/inertia";
import { Pagy } from "@blazetrails/pagy";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ApplicationController } from "./application-controller.js";

const users = () => [
  { id: 1, name: "User 1" },
  { id: 2, name: "User 2" },
];

export class InertiaRenderTestController extends ApplicationController {
  static readonly AUTH = Object.freeze({ user: "Brandon" });

  static {
    this.inertiaShare({ only: ["sharedDeferredProps"] }, () => ({
      grit: InertiaRails.defer(() => "intense"),
    }));

    this.inertiaShare({ only: ["sharedScrollTest"] }, () => {
      const pagy = new Pagy.Offset({ next: 2, page: 1, count: 100 });
      return { users: InertiaRails.scroll(pagy, users) };
    });

    this.inertiaShare({ only: ["sharedOnceProps"] }, () => ({
      shared_cached: InertiaRails.once(() => "shared once data"),
    }));
  }

  async props(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brandon",
        sport: () => "hockey",
      },
    });
  }

  async htmlProps(): Promise<void> {
    await this.render({ inertia: "TestComponent", props: { name: "<b>Fish & Chips</b>" } });
  }

  async ssrCacheDisabled(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brandon",
        sport: () => "hockey",
      },
      ssrCache: false,
    });
  }

  async exceptProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        flat: "flat param",
        optional: InertiaRails.optional(() => "optional param"),
        nested_optional: InertiaRails.optional(() => ({
          first: "first nested optional param",
        })),
        nested: {
          first: "first nested param",
          second: "second nested param",
        },
        always: InertiaRails.always(() => "always prop"),
      },
    });
  }

  async dottedProps(): Promise<void> {
    const { AUTH } = InertiaRenderTestController;
    await this.render({ inertia: "TestComponent", props: { auth: AUTH, "auth.role": "admin" } });
  }

  async dottedFirstProps(): Promise<void> {
    const { AUTH } = InertiaRenderTestController;
    await this.render({
      inertia: "TestComponent",
      props: { "auth.role": "admin", auth: () => AUTH },
    });
  }

  async deeplyNestedProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        flat: "flat param",
        optional: InertiaRails.optional(() => "optional param"),
        nested_optional: InertiaRails.optional(() => ({
          first: "first nested optional param",
        })),
        nested: {
          first: "first nested param",
          second: "second nested param",
          evaluated: () => ({
            first: "first evaluated nested param",
            second: "second evaluated nested param",
          }),
          deeply_nested: {
            first: "first deeply nested param",
            second: false,
            what_about_nil: null,
            what_about_empty_hash: {},
            deeply_nested_always: InertiaRails.always(() => "deeply nested always prop"),
            deeply_nested_optional: InertiaRails.optional(() => "deeply nested optional prop"),
          },
        },
        always: InertiaRails.always(() => "always prop"),
      },
    });
  }

  async viewData(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      viewData: {
        name: "Brian",
        sport: "basketball",
      },
    });
  }

  async component(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  async varyHeader(): Promise<void> {
    this.response.headers.set("Vary", "Accept-Language");

    await this.render({ inertia: "TestComponent" });
  }

  async varyHeaderWithInertia(): Promise<void> {
    this.response.headers.set("Vary", "Accept-Language, X-Inertia");

    await this.render({ inertia: "TestComponent" });
  }

  async conditionalGet(): Promise<void> {
    await this.freshWhen(null, { etag: "shared-v1" });
    if (!this.performed) {
      await this.render({ inertia: "TestComponent", props: { name: "conditional" } });
    }
  }

  async conditionalPartial(): Promise<void> {
    await this.freshWhen(null, { etag: "shared-v1" });
    if (!this.performed) {
      await this.render({ inertia: "TestComponent", props: { name: "Brian", sport: "hockey" } });
    }
  }

  async conditionalStrong(): Promise<void> {
    await this.freshWhen(null, { strongEtag: "strong-v1" });
    if (!this.performed) {
      await this.render({ inertia: "TestComponent", props: { name: "strong" } });
    }
  }

  async conditionalLastModified(): Promise<void> {
    await this.freshWhen(null, { lastModified: Time.utc(2026, 1, 1) });
    if (!this.performed) {
      await this.render({ inertia: "TestComponent", props: { name: "lm" } });
    }
  }

  async conditionalStale(): Promise<void> {
    if (!(await this.isStale(null, { etag: "stale-v1" }))) return;

    await this.render({ inertia: "TestComponent", props: { name: "stale" } });
  }

  async lazyProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        sport: InertiaRails.lazy("basketball"),
        level: InertiaRails.lazy(null, () => "worse than he believes"),
        grit: InertiaRails.lazy(() => "intense"),
      },
    });
  }

  async optionalProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        regular: 1,
        optional: InertiaRails.optional(() => 1),
        another_optional: InertiaRails.optional(() => 1),
      },
    });
  }

  async alwaysProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        always: InertiaRails.always(() => "always prop"),
        regular: "regular prop",
        optional: InertiaRails.optional(() => "optional prop"),
        another_optional: InertiaRails.optional(() => "another optional prop"),
      },
    });
  }

  async mergeProps(): Promise<void> {
    const deepId = () => ({ deep: [{ id: 1 }] });
    const ids = () => [{ id: 1 }];
    await this.render({
      inertia: "TestComponent",
      props: {
        merge: InertiaRails.merge(() => "merge prop"),
        match_on: InertiaRails.merge({ matchOn: "id" }, ids),
        deep_merge: InertiaRails.deepMerge(() => ({ deep: "merge prop" })),
        deep_match_on: InertiaRails.deepMerge({ matchOn: "deep.id" }, deepId),
        regular: "regular prop",
        deferred_merge: InertiaRails.defer({ merge: true }, () => "deferred and merge prop"),
        deferred_match_on: InertiaRails.defer({ merge: true, matchOn: "id" }, ids),
        deferred_deep_merge: InertiaRails.defer({ deepMerge: true }, () => ({
          deep: "deferred and merge prop",
        })),
        deferred_deep_match_on: InertiaRails.defer({ deepMerge: true, matchOn: "deep.id" }, deepId),
        deferred: InertiaRails.defer(() => "deferred"),
      },
    });
  }

  async deferredProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        sport: InertiaRails.defer({ group: "other" }, () => "basketball"),
        level: InertiaRails.defer(() => "worse than he believes"),
        grit: InertiaRails.defer(() => "intense"),
      },
    });
  }

  async rescuedDeferredProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        permissions: InertiaRails.defer({ rescue: true }, () => {
          throw new RuntimeError("boom");
        }),
      },
    });
  }

  async sharedDeferredProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
      },
    });
  }

  async scrollTest(): Promise<void> {
    const pagy = new Pagy.Offset({ next: 2, page: 1, count: 100 });

    await this.render({
      inertia: "TestComponent",
      props: { users: InertiaRails.scroll(pagy, users) },
    });
  }

  async sharedScrollTest(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  async deferredScrollTest(): Promise<void> {
    const pagy = new Pagy.Offset({ next: 2, page: 1, count: 100 });

    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        users: InertiaRails.scroll(pagy, { defer: true }, users),
      },
    });
  }

  async deferredScrollTestCustomGroup(): Promise<void> {
    const pagy = new Pagy.Offset({ next: 2, page: 1, count: 100 });

    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        users: InertiaRails.scroll(pagy, { defer: true, group: "custom" }, users),
      },
    });
  }

  async prependMergeTest(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        prepend_prop: InertiaRails.merge({ prepend: true }, () => ["item1", "item2"]),
        append_prop: InertiaRails.merge(() => ["item3", "item4"]),
      },
    });
  }

  async nestedPathsTest(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        foo: InertiaRails.merge({ append: { data: "id" } }, () => ({
          data: [{ id: 1 }, { id: 2 }],
        })),
        bar: InertiaRails.merge({ prepend: { "data.items": "uuid" } }, () => ({
          data: { items: [{ uuid: 1 }, { uuid: 2 }] },
        })),
      },
    });
  }

  async resetTest(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        merge_prop: InertiaRails.merge(() => "merge value"),
        regular_prop: "regular value",
      },
    });
  }

  async onceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        cached_data: InertiaRails.once(() => "expensive data"),
        regular: "regular prop",
      },
    });
  }

  async liveProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        visitors: InertiaRails.live("exhibit", { throttle: 4000 }, () => 3),
        regular: "regular prop",
      },
    });
  }

  async oncePropsWithExpiresIn(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        cached_data: InertiaRails.once(
          { expiresIn: hours(1) },
          () => "expensive data with expiration",
        ),
      },
    });
  }

  async oncePropsWithCustomKey(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        cached_data: InertiaRails.once(
          { key: "my_custom_key" },
          () => "expensive data with custom key",
        ),
      },
    });
  }

  async deferredOnceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        deferred_cached: InertiaRails.defer({ once: true }, () => "deferred and cached"),
      },
    });
  }

  async sharedOnceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
      },
    });
  }

  async nestedOnceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        nested: {
          cached: InertiaRails.once(() => "nested cached data"),
        },
        regular: "regular prop",
      },
    });
  }

  async multipleOnceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        cached_one: InertiaRails.once(() => "first cached"),
        cached_two: InertiaRails.once(() => "second cached"),
        regular: "regular prop",
      },
    });
  }

  async oncePropsNotFresh(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        cached_data: new OnceProp(() => "cached data"),
        regular: "regular prop",
      },
    });
  }

  async oncePropsFresh(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        cached_data: new OnceProp({ fresh: true }, () => "fresh data"),
        regular: "regular prop",
      },
    });
  }

  async oncePropsFreshAndNonFresh(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        foo: new OnceProp({ fresh: true }, () => "bar"),
        baz: new OnceProp(() => "qux"),
      },
    });
  }

  async mergeOnceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        activity: InertiaRails.merge({ once: true }, () => [{ id: 1, action: "login" }]),
        regular: "regular prop",
      },
    });
  }

  async optionalOnceProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        categories: InertiaRails.optional({ once: true }, () => ["category1", "category2"]),
        regular: "regular prop",
      },
    });
  }

  async optionalCachedProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        categories: InertiaRails.optional({ cache: "categories_key" }, () => [
          "category1",
          "category2",
        ]),
        regular: "regular prop",
      },
    });
  }

  async cachedProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        stats: InertiaRails.cache("stats_key", () => ({ count: 42 })),
      },
    });
  }

  async cachedDeferredProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        name: "Brian",
        feed: InertiaRails.defer({ cache: "feed_key", group: "feed" }, () => ["fresh_item"]),
      },
    });
  }
}
