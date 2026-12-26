import "./test-helper.js";
import { describe, expectTypeOf, it } from "vitest";
import {
  InertiaRails,
  type Deferred,
  type InertiaPages,
  type Merge,
  type Optional,
  type PageProps,
} from "../lib/index.js";
import type { ApplicationController } from "./dummy/app/controllers/application-controller.js";

interface User {
  id: number;
  name: string;
}

declare module "../lib/index.js" {
  interface InertiaPages {
    "PageProps/Index": {
      users: User[];
      feed: Merge<string[]>;
      stats: Deferred<{ total: number }>;
      detail?: Optional<string>;
    };
  }
}

type Render = ApplicationController["render"];
const users: User[] = [];
const feed: string[] = [];
const stats = { total: 1 };
const typeOnly = (_block: (render: Render) => void) => undefined;

describe("InertiaPages", () => {
  it("accepts a registered page's props as values, blocks and prop objects", () => {
    typeOnly((render) => {
      void render({ inertia: "PageProps/Index", props: { users, feed, stats } });
      void render({
        inertia: "PageProps/Index",
        props: {
          users: () => users,
          feed: InertiaRails.merge(async () => feed),
          stats: InertiaRails.defer(() => stats),
          detail: InertiaRails.optional(() => "detail"),
        },
      });
    });
  });

  it("rejects a missing or mistyped prop", () => {
    typeOnly((render) => {
      // @ts-expect-error `users` is missing
      void render({ inertia: "PageProps/Index", props: { feed, stats } });
      // @ts-expect-error `props` is missing
      void render({ inertia: "PageProps/Index" });
      // @ts-expect-error `users` is not a list of users
      void render({ inertia: "PageProps/Index", props: { users: "none", feed, stats } });
      // @ts-expect-error the block answers the wrong type
      void render({
        inertia: "PageProps/Index",
        props: { users: () => [1], feed, stats },
      });
      // @ts-expect-error a deferred prop has the wrong type
      void render({
        inertia: "PageProps/Index",
        props: { users, feed, stats: InertiaRails.defer(() => ({ total: "1" })) },
      });
    });
  });

  it("leaves an unregistered page untyped", () => {
    typeOnly((render) => {
      void render({ inertia: "PageProps/Other", props: { anything: 1 } });
      void render({ inertia: "PageProps/Other" });
      void render({ inertia: { users: 1 } });
      void render({ inertia: true });
      void render({ json: { id: 1 } });
    });
  });

  it("answers the props the client page receives", () => {
    expectTypeOf<PageProps<"PageProps/Index">>().toEqualTypeOf<InertiaPages["PageProps/Index"]>();
    expectTypeOf<PageProps<"PageProps/Index">["stats"]>().toEqualTypeOf<
      { total: number } | undefined
    >();
  });
});
