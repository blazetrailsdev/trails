import type { Json } from "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { InertiaRails, PropEvaluator, PropsResolver, ScrollProp } from "../../lib/index.js";
import "../test-helper.js";
import { ActiveSupportJSON, isPresent, extractOptionsBang } from "@blazetrails/activesupport";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Trails } from "@blazetrails/trailties";

describe("InertiaRails::PropsResolver", () => {
  const evaluator = new PropEvaluator({} as never);

  async function resolve(props: Record<string, unknown>, { visit = {} }: { visit?: object } = {}) {
    const resolver = new PropsResolver(props, { evaluator: evaluator, visit });
    const [resolvedProps, metadata] = await resolver.resolve();
    return { props: resolvedProps, ...metadata } as unknown as Json;
  }

  async function resolvePartial(props: Record<string, unknown>, ...only: unknown[]) {
    const visitOpts = extractOptionsBang(only);
    return resolve(props, { visit: { component: true, only: only.flat(), ...visitOpts } });
  }

  describe("the same value in different places", () => {
    it("calls a closure that a closure returned", async () => {
      expect((await resolve({ a: () => () => 1 })).props).toEqual({ a: 1 });
    });

    it("treats a prop type in an array as a prop", async () => {
      const page = await resolve({
        a: [InertiaRails.optional(() => 1), InertiaRails.defer(() => 2), 3],
      });
      expect(page.props).toEqual({ a: [null, null, 3] });
      expect(page.deferredProps).toEqual({ default: ["a.1"] });
    });

    it("leaves nil where an array element resolves to nothing", async () => {
      expect((await resolve({ a: [() => InertiaRails.optional(() => 1)] })).props).toEqual({
        a: [null],
      });
    });

    it("leaves nil for a nested array the partial reload skips", async () => {
      expect((await resolvePartial({ a: [[1, 2], [3]] }, "a.0")).props).toEqual({
        a: [[1, 2], null],
      });
    });

    it("sends a serializer that returns itself as it is", async () => {
      const itselfSerializer = {
        toInertia() {
          return this;
        },
      };

      expect((await resolve({ a: itselfSerializer })).props.a).toBe(itselfSerializer);
    });

    it("serializes a Hash or an Array with `to_inertia` that a closure returns", async () => {
      const user = new (class extends Map<string, unknown> {
        toInertia() {
          return { name: "Jonathan" };
        }
      })();
      const users = new (class extends Array {
        toInertia() {
          return ["Jonathan"];
        }
      })(1);
      expect((await resolve({ user: () => user, users: () => users })).props).toEqual({
        user: { name: "Jonathan" },
        users: ["Jonathan"],
      });
    });
  });

  describe("closure resolution", () => {
    it("resolves a top-level closure", async () => {
      const page = await resolve({ auth: () => ({ user: "Jonathan" }) });
      expect(page.props.auth).toEqual({ user: "Jonathan" });
    });

    it("resolves a closure inside a hash", async () => {
      const page = await resolve({ auth: { user: () => "Jonathan" } });
      expect(page.props.auth.user).toBe("Jonathan");
    });
  });

  describe("AlwaysProp", () => {
    it("resolves nested always prop", async () => {
      const page = await resolve({ auth: { user: InertiaRails.always(() => "Jonathan") } });
      expect(page.props.auth.user).toBe("Jonathan");
    });

    it("includes top-level always prop even when not requested in partial", async () => {
      const page = await resolvePartial(
        { other: "value", errors: InertiaRails.always(() => ({ name: "required" })) },
        "other",
      );
      expect(page.props.other).toBe("value");
      expect(page.props.errors).toEqual({ name: "required" });
    });

    it("includes nested always prop on partial request for sibling", async () => {
      const page = await resolvePartial(
        { auth: { user: "Jonathan", errors: InertiaRails.always(() => ({ name: "required" })) } },
        "auth.user",
      );
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth.errors).toEqual({ name: "required" });
    });
  });

  describe("MergeProp", () => {
    it("resolves top-level merge prop with metadata", async () => {
      const page = await resolve({ posts: InertiaRails.merge(() => [{ id: 1 }]) });
      expect(page.props.posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toContain("posts");
    });

    it("includes nested merge prop on partial request with metadata", async () => {
      const page = await resolvePartial(
        { feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) } },
        "feed.posts",
      );
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toContain("feed.posts");
    });

    it("resolves nested merge prop with dot-path metadata", async () => {
      const page = await resolve({ feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) } });
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toContain("feed.posts");
    });

    it("collects prepend metadata", async () => {
      const page = await resolve({
        posts: InertiaRails.merge({ prepend: true }, () => ["a", "b"]),
      });
      expect(page.prependProps).toContain("posts");
    });

    it("collects nested prepend metadata with dot-path", async () => {
      const page = await resolve({
        feed: { posts: InertiaRails.merge({ prepend: true }, () => ["a", "b"]) },
      });
      expect(page.prependProps).toContain("feed.posts");
    });

    it("collects nested deep merge metadata with dot-path", async () => {
      const page = await resolve({
        settings: { preferences: InertiaRails.deepMerge(() => ({ theme: "dark" })) },
      });
      expect(page.deepMergeProps).toContain("settings.preferences");
    });

    it("collects nested merge prop with nested append path", async () => {
      const page = await resolve({
        feed: { posts: InertiaRails.merge({ append: "data" }, () => ({ data: [{ id: 1 }] })) },
      });
      expect(page.mergeProps).toContain("feed.posts.data");
    });

    it("collects nested merge prop with match_on metadata", async () => {
      const page = await resolve({
        feed: { posts: InertiaRails.deepMerge({ matchOn: "id" }, () => [{ id: 1 }]) },
      });
      expect(page.deepMergeProps).toContain("feed.posts");
      expect(page.matchPropsOn).toContain("feed.posts.id");
    });

    it("suppresses nested merge metadata on reset", async () => {
      const page = await resolve(
        { feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) } },
        { visit: { component: true, only: ["feed.posts"], reset: ["feed.posts"] } },
      );
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page).not.toHaveKey("mergeProps");
    });

    it("collects nested merge metadata on exact partial request", async () => {
      const page = await resolvePartial(
        { feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) } },
        "feed.posts",
      );
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toContain("feed.posts");
    });

    it("collects nested merge metadata when parent is requested", async () => {
      const page = await resolvePartial(
        { feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) } },
        "feed",
      );
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toContain("feed.posts");
    });
  });

  describe("OptionalProp", () => {
    it("excludes optional prop from initial load", async () => {
      let resolved = false;
      const page = await resolve({
        user: "Jonathan",
        permissions: InertiaRails.optional(() => {
          resolved = true;
          return ["admin"];
        }),
      });
      expect(page.props.user).toBe("Jonathan");
      expect(page.props).not.toHaveKey("permissions");
      expect(resolved).toBe(false);
    });

    it("includes optional prop on partial request", async () => {
      const page = await resolvePartial(
        { user: "Jonathan", permissions: InertiaRails.optional(() => ["admin"]) },
        "permissions",
      );
      expect(page.props.permissions).toEqual(["admin"]);
    });

    it("excludes nested optional prop from initial load without resolving", async () => {
      let resolved = false;
      const page = await resolve({
        auth: {
          user: "Jonathan",
          permissions: InertiaRails.optional(() => {
            resolved = true;
            return ["admin"];
          }),
        },
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("permissions");
      expect(resolved).toBe(false);
    });

    it("includes nested optional prop on partial request", async () => {
      const page = await resolvePartial(
        { auth: { user: "Jonathan", permissions: InertiaRails.optional(() => ["admin"]) } },
        "auth.permissions",
      );
      expect(page.props.auth.permissions).toEqual(["admin"]);
    });

    it("deeply nested optional prop is included on partial request", async () => {
      const page = await resolvePartial(
        { app: { auth: { permissions: InertiaRails.optional(() => ["admin"]) } } },
        "app.auth.permissions",
      );
      expect(page.props.app.auth.permissions).toEqual(["admin"]);
    });

    it("lists a deferred group once when it is named as a Symbol and as a String", async () => {
      const page = await resolve({
        a: InertiaRails.defer({ group: "side" }, () => 1),
        b: InertiaRails.defer({ group: "side" }, () => 2),
      });
      expect(page.deferredProps).toEqual({ side: ["a", "b"] });
    });

    it("dot-notation optional prop is excluded from initial load", async () => {
      const page = await resolve({
        "auth.user.permissions": InertiaRails.optional(() => ["edit-posts"]),
        "auth.user.name": "Jonathan",
      });
      expect(page.props.auth.user.name).toBe("Jonathan");
      expect(page.props.auth.user).not.toHaveKey("permissions");
    });

    it("dot-notation optional prop is included on partial request", async () => {
      const page = await resolvePartial(
        {
          "auth.user.permissions": InertiaRails.optional(() => ["edit-posts", "delete-posts"]),
          "auth.user.name": "Jonathan",
        },
        "auth.user.permissions",
      );
      expect(page.props.auth.user.permissions).toEqual(["edit-posts", "delete-posts"]);
    });

    it("optional props inside indexed arrays are excluded from initial load", async () => {
      let resolved = false;
      const page = await resolve({
        foos: [
          {
            foo: "bar-1",
            bar: InertiaRails.optional(() => {
              resolved = true;
              return "expensive-data-1";
            }),
          },
          { foo: "bar-2", bar: InertiaRails.optional(() => "expensive-data-2") },
        ],
      });
      expect(page.props.foos[0].foo).toBe("bar-1");
      expect(page.props.foos[0]).not.toHaveKey("bar");
      expect(resolved).toBe(false);
    });

    it("optional props inside indexed arrays are resolved on partial request", async () => {
      const page = await resolvePartial(
        {
          foos: [
            { foo: "bar-1", bar: InertiaRails.optional(() => "expensive-data-1") },
            { foo: "bar-2", bar: InertiaRails.optional(() => "expensive-data-2") },
          ],
        },
        "foos",
      );
      expect(page.props.foos[0].bar).toBe("expensive-data-1");
      expect(page.props.foos[1].bar).toBe("expensive-data-2");
    });

    it("deferred prop inside indexed array uses indexed path in metadata", async () => {
      const page = await resolve({
        foos: [{ name: "First", notifications: InertiaRails.defer(() => ["msg"]) }],
      });
      expect(page.props.foos[0].name).toBe("First");
      expect(page.props.foos[0]).not.toHaveKey("notifications");
      expect(page.deferredProps).toEqual({ default: ["foos.0.notifications"] });
    });

    it("delivers a deferred prop at the array index it was announced under", async () => {
      const props = {
        foos: [{ name: "First" }, { notifications: InertiaRails.defer(() => ["msg"]) }],
      };
      expect((await resolve(props)).deferredProps).toEqual({ default: ["foos.1.notifications"] });
      expect((await resolvePartial(props, "foos.1.notifications")).props.foos).toEqual([
        {},
        { notifications: ["msg"] },
      ]);
    });

    it("merge prop inside indexed array uses indexed path in metadata", async () => {
      const page = await resolve({
        foos: [{ name: "First", posts: InertiaRails.merge(() => [{ id: 1 }]) }],
      });
      expect(page.props.foos[0].posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toEqual(["foos.0.posts"]);
    });

    it("deferred prop inside indexed array is resolved on partial request for parent", async () => {
      const page = await resolvePartial(
        { foos: [{ name: "First", notifications: InertiaRails.defer(() => ["msg"]) }] },
        "foos",
      );
      expect(page.props.foos[0].name).toBe("First");
      expect(page.props.foos[0].notifications).toEqual(["msg"]);
    });

    it("optional prop inside indexed array is resolved by indexed path", async () => {
      const page = await resolvePartial(
        {
          foos: [
            { name: "First", bar: InertiaRails.optional(() => "expensive-1") },
            { name: "Second", bar: InertiaRails.optional(() => "expensive-2") },
          ],
        },
        "foos.0.bar",
      );
      expect(page.props.foos.length).toBe(2);
      expect(page.props.foos[0].bar).toBe("expensive-1");
      expect(page.props.foos[0]).not.toHaveKey("name");
      expect(page.props.foos[1]).toEqual({});
    });

    it("non-indexed field path does not match inside indexed array", async () => {
      const page = await resolvePartial(
        { foos: [{ name: "First", bar: InertiaRails.optional(() => "expensive-1") }] },
        "foos.bar",
      );
      expect(page.props.foos).toEqual([{}]);
    });

    it("closure returning array with optional prop excludes it on initial load", async () => {
      let resolved = false;
      const page = await resolve({
        foos: () => [
          {
            name: "First",
            bar: InertiaRails.optional(() => {
              resolved = true;
              return "expensive";
            }),
          },
        ],
      });
      expect(page.props.foos[0].name).toBe("First");
      expect(page.props.foos[0]).not.toHaveKey("bar");
      expect(resolved).toBe(false);
    });

    it("closure returning array with optional prop resolves on partial request", async () => {
      const page = await resolvePartial(
        { foos: () => [{ name: "First", bar: InertiaRails.optional(() => "expensive") }] },
        "foos",
      );
      expect(page.props.foos[0].name).toBe("First");
      expect(page.props.foos[0].bar).toBe("expensive");
    });

    it("closure returning array with deferred prop collects indexed metadata", async () => {
      const page = await resolve({
        foos: () => [{ name: "First", notifications: InertiaRails.defer(() => ["msg"]) }],
      });
      expect(page.props.foos[0].name).toBe("First");
      expect(page.props.foos[0]).not.toHaveKey("notifications");
      expect(page.deferredProps).toEqual({ default: ["foos.0.notifications"] });
    });

    it("dot-notation with indexed array excludes optional on initial load", async () => {
      const page = await resolve({
        "foos.items": [{ name: "First", bar: InertiaRails.optional(() => "expensive") }],
      });
      expect(page.props.foos.items[0].name).toBe("First");
      expect(page.props.foos.items[0]).not.toHaveKey("bar");
    });

    it("dot-notation with indexed array resolves optional on partial request", async () => {
      const page = await resolvePartial(
        { "foos.items": [{ name: "First", bar: InertiaRails.optional(() => "expensive") }] },
        "foos.items",
      );
      expect(page.props.foos.items[0].name).toBe("First");
      expect(page.props.foos.items[0].bar).toBe("expensive");
    });
  });

  describe("array slots", () => {
    it("sends only direct always props from an excluded hash slot", async () => {
      const calls: string[] = [];
      const rows = [
        { id: 1 },
        {
          message: InertiaRails.always(() => "hello"),
          count: () => calls.push("count"),
          nested: { other: InertiaRails.always(() => calls.push("other")) },
        },
      ];
      expect((await resolvePartial({ rows: rows }, "rows.0")).props.rows).toEqual([
        { id: 1 },
        { message: "hello" },
      ]);
      expect(calls).toBeEmpty();
    });

    it("projects collection serializers inside otherwise plain arrays and beside lazy values", async () => {
      const row = new (class extends Map<string, unknown> {
        toInertia() {
          return { label: "visible" };
        }
      })([["internal", 1]]);
      const list = new (class extends Array<unknown> {
        toInertia() {
          return ["visible"];
        }
      })("internal" as never);
      expect(
        (await resolve({ rows: [row], lists: [[list]], mixed: [row, list, () => 1] })).props,
      ).toEqual({
        rows: [{ label: "visible" }],
        lists: [[["visible"]]],
        mixed: [{ label: "visible" }, ["visible"], 1],
      });
    });

    it("leaves a nil slot without calling a collection serializer at an excluded index", async () => {
      const row = new (class extends Map<string, unknown> {
        toInertia() {
          throw new RuntimeError("called");
        }
      })([["internal", 1]]);
      expect((await resolvePartial({ rows: [row, { id: 2 }] }, "rows.1")).props).toEqual({
        rows: [null, { id: 2 }],
      });
    });

    it("keeps an unrequested hash element as an empty hash and filters the requested one", async () => {
      const page = await resolvePartial(
        {
          rows: [
            { name: "First", secret: "s" },
            { name: "Second", secret: "s" },
          ],
        },
        "rows.1.name",
      );
      expect(page.props.rows).toEqual([{}, { name: "Second" }]);
    });

    it("does not evaluate a closure at an unrequested index and keeps its slot as nil", async () => {
      let executed = false;
      const page = await resolvePartial(
        {
          rows: [
            { name: "First" },
            () => {
              executed = true;
            },
          ],
        },
        "rows.0.name",
      );
      expect(executed).toBe(false);
      expect(page.props.rows).toEqual([{ name: "First" }, null]);
    });

    it("does not evaluate a closure at an except-ed index and keeps its slot as nil", async () => {
      let executed = false;
      const page = await resolve(
        {
          rows: [
            { name: "First" },
            () => {
              executed = true;
            },
            { name: "Third" },
          ],
        },
        { visit: { component: true, only: ["rows"], except: ["rows.1"] } },
      );
      expect(executed).toBe(false);
      expect(page.props.rows).toEqual([{ name: "First" }, null, { name: "Third" }]);
    });

    it("evaluates a closure at a requested index", async () => {
      const page = await resolvePartial({ rows: ["zero", () => "one"] }, "rows.1");
      expect(page.props.rows).toEqual([null, "one"]);
    });

    it("applies an indexed except path to an array of plain hashes", async () => {
      const props = { rows: [{ name: "n", secret: "s" }] };
      const page = await resolve(props, { visit: { component: true, except: ["rows.0.secret"] } });
      expect(page.props.rows).toEqual([{ name: "n" }]);
    });

    it("keeps filtering below a second array level", async () => {
      const props = { rows: [[{ name: "n", secret: "s" }]] };
      expect(
        (await resolve(props, { visit: { component: true, except: ["rows.0.0.secret"] } })).props
          .rows,
      ).toEqual([[{ name: "n" }]]);
      expect(
        (await resolve(props, { visit: { component: true, only: ["rows.0.0.name"] } })).props.rows,
      ).toEqual([[{ name: "n" }]]);
    });

    it("leaves an array alone on a full load", async () => {
      const props = { rows: [{ name: "n" }, "plain", null] };
      expect((await resolve(props)).props.rows).toEqual([{ name: "n" }, "plain", null]);
    });
  });

  describe("DeferProp", () => {
    it("excludes deferred prop from initial load without resolving", async () => {
      let resolved = false;
      const page = await resolve({
        name: "Jonathan",
        notifications: InertiaRails.defer(() => {
          resolved = true;
          return [];
        }),
      });
      expect(page.props.name).toBe("Jonathan");
      expect(page.props).not.toHaveKey("notifications");
      expect(page.deferredProps).toEqual({ default: ["notifications"] });
      expect(resolved).toBe(false);
    });

    it("includes deferred prop on partial request", async () => {
      const page = await resolvePartial(
        { name: "Jonathan", notifications: InertiaRails.defer(() => ["msg"]) },
        "notifications",
      );
      expect(page.props.notifications).toEqual(["msg"]);
    });

    it("preserves deferred group", async () => {
      const page = await resolve({
        sport: InertiaRails.defer({ group: "sidebar" }, () => "hockey"),
        level: InertiaRails.defer(() => "pro"),
      });
      expect(page.deferredProps).toEqual({ sidebar: ["sport"], default: ["level"] });
    });

    it("excludes nested deferred prop from initial load with dot-path metadata", async () => {
      let resolved = false;
      const page = await resolve({
        auth: {
          user: "Jonathan",
          notifications: InertiaRails.defer(() => {
            resolved = true;
            return [];
          }),
        },
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("notifications");
      expect(page.deferredProps).toEqual({ default: ["auth.notifications"] });
      expect(resolved).toBe(false);
    });

    it("nested deferred prop preserves group", async () => {
      const page = await resolve({
        auth: {
          notifications: InertiaRails.defer({ group: "sidebar" }, () => []),
          messages: InertiaRails.defer({ group: "sidebar" }, () => []),
        },
      });
      expect(page.deferredProps).toEqual({ sidebar: ["auth.notifications", "auth.messages"] });
    });

    it("includes nested deferred prop on partial request", async () => {
      const page = await resolvePartial(
        { auth: { user: "Jonathan", notifications: InertiaRails.defer(() => ["msg"]) } },
        "auth.notifications",
      );
      expect(page.props.auth.notifications).toEqual(["msg"]);
    });

    it("deeply nested deferred prop is excluded with dot-path metadata", async () => {
      const page = await resolve({
        app: { auth: { notifications: InertiaRails.defer({ group: "alerts" }, () => []) } },
      });
      expect(page.props).not.toHaveKey("app");
      expect(page.deferredProps).toEqual({ alerts: ["app.auth.notifications"] });
    });

    it("deferred props at mixed depths collect correct metadata", async () => {
      const page = await resolve({
        foo: InertiaRails.defer(() => "bar"),
        nested: { a: "b", c: InertiaRails.defer(() => "d") },
      });
      expect(page.props).not.toHaveKey("foo");
      expect(page.props.nested.a).toBe("b");
      expect(page.props.nested).not.toHaveKey("c");
      expect(page.deferredProps).toEqual({ default: ["foo", "nested.c"] });
    });

    it("deferred props at mixed depths resolve on partial request", async () => {
      const page = await resolvePartial(
        {
          foo: InertiaRails.defer(() => "bar"),
          nested: { a: "b", c: InertiaRails.defer(() => "d") },
        },
        "foo",
        "nested.c",
      );
      expect(page.props.foo).toBe("bar");
      expect(page.props.nested.c).toBe("d");
      expect(page.props.nested).not.toHaveKey("a");
      expect(page).not.toHaveKey("deferredProps");
    });

    it("collects deferred + merge metadata together", async () => {
      const page = await resolve({ posts: InertiaRails.defer({ merge: true }, () => [{ id: 1 }]) });
      expect(page.props).not.toHaveKey("posts");
      expect(page.deferredProps).toEqual({ default: ["posts"] });
      expect(page.mergeProps).toContain("posts");
    });

    it("collects nested deferred + merge metadata together", async () => {
      const page = await resolve({
        feed: { posts: InertiaRails.defer({ merge: true }, () => [{ id: 1 }]) },
      });
      expect(page.props).not.toHaveKey("feed");
      expect(page.deferredProps).toEqual({ default: ["feed.posts"] });
      expect(page.mergeProps).toContain("feed.posts");
    });

    it("multiple deferred props inside closure are excluded from initial load", async () => {
      let notificationsResolved = false;
      let rolesResolved = false;
      const page = await resolve({
        auth: () => ({
          user: "Jonathan",
          notifications: InertiaRails.defer(() => {
            notificationsResolved = true;
            return ["msg"];
          }),
          roles: InertiaRails.defer(() => {
            rolesResolved = true;
            return ["admin"];
          }),
        }),
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("notifications");
      expect(page.props.auth).not.toHaveKey("roles");
      expect(notificationsResolved).toBe(false);
      expect(rolesResolved).toBe(false);
    });

    it("multiple deferred props inside closure are resolved on partial request", async () => {
      const page = await resolvePartial(
        {
          auth: () => ({
            user: "Jonathan",
            notifications: InertiaRails.defer(() => ["msg"]),
            roles: InertiaRails.defer(() => ["admin"]),
          }),
        },
        "auth.notifications",
        "auth.roles",
      );
      expect(page.props.auth.notifications).toEqual(["msg"]);
      expect(page.props.auth.roles).toEqual(["admin"]);
    });
  });

  describe("DeferProp with rescue", () => {
    it("omits a rescued prop and records it in rescuedProps on partial request", async () => {
      const page = await resolvePartial(
        {
          name: "Jonathan",
          permissions: InertiaRails.defer({ rescue: true }, () => {
            throw new RuntimeError("boom");
          }),
        },
        "name",
        "permissions",
      );
      expect(page.props.name).toBe("Jonathan");
      expect(page.props).not.toHaveKey("permissions");
      expect(page.rescuedProps).toEqual(["permissions"]);
    });

    it("records nested rescued props using their dot-path", async () => {
      const page = await resolvePartial(
        {
          auth: {
            user: "Jonathan",
            notifications: InertiaRails.defer({ rescue: true }, () => {
              throw new RuntimeError("boom");
            }),
          },
        },
        "auth.user",
        "auth.notifications",
      );
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("notifications");
      expect(page.rescuedProps).toEqual(["auth.notifications"]);
    });

    it("records a rescued prop by its own name after the walk went into it", async () => {
      const unserializable = {
        asJson(): unknown {
          throw new RuntimeError("boom");
        },
      };

      const page = await resolvePartial(
        {
          feed: InertiaRails.defer({ rescue: true }, () => ({
            posts: InertiaRails.merge(() => [1]),
            broken: unserializable,
          })),
        },
        "feed",
      );
      expect(page.rescuedProps).toEqual(["feed"]);
    });

    it("leaves out a rescued prop when the partial reload asks for none of its keys", async () => {
      const page = await resolvePartial(
        { feed: InertiaRails.defer({ rescue: true }, () => ({ posts: [1] })) },
        "feed.missing",
      );
      expect(page.props).toEqual({});
      expect(page).not.toHaveKey("rescuedProps");
    });

    it("resolves a rescued prop normally when no error is raised", async () => {
      const page = await resolvePartial(
        { permissions: InertiaRails.defer({ rescue: true }, () => ["read", "write"]) },
        "permissions",
      );
      expect(page.props.permissions).toEqual(["read", "write"]);
      expect(page).not.toHaveKey("rescuedProps");
    });

    it("rescues errors raised while serializing the prop value", async () => {
      const unserializable = new (class {
        asJson(..._args: unknown[]) {
          throw new RuntimeError("boom while serializing");
        }
      })();
      const page = await resolvePartial(
        { permissions: InertiaRails.defer({ rescue: true }, () => unserializable) },
        "permissions",
      );
      expect(page.props).not.toHaveKey("permissions");
      expect(page.rescuedProps).toEqual(["permissions"]);
    });

    it("reports the rescued error via the Rails error reporter", async () => {
      const error = new RuntimeError("boom");
      vi.spyOn(Trails.error, "report").mockReturnValue(null);
      await resolvePartial(
        {
          permissions: InertiaRails.defer({ rescue: true }, () => {
            throw error;
          }),
        },
        "permissions",
      );
      expect(Trails.error.report).toHaveBeenCalledWith(error, { handled: true });
    });

    it("does not rescue errors for deferred props without the rescue option", async () => {
      await expect(async () => {
        await resolvePartial(
          {
            permissions: InertiaRails.defer(() => {
              throw new RuntimeError("boom");
            }),
          },
          "permissions",
        );
      }).rejects.toThrow("boom");
    });
  });

  describe("OnceProp", () => {
    it("resolves once prop on initial load", async () => {
      const page = await resolve({ locale: InertiaRails.once(() => "en") });
      expect(page.props.locale).toBe("en");
      expect(page.onceProps).toEqual({ locale: { prop: "locale" } });
    });

    it("once prop with custom key", async () => {
      const page = await resolve({ locale: InertiaRails.once({ key: "app-locale" }, () => "en") });
      expect(page.onceProps).toEqual({ "app-locale": { prop: "locale" } });
    });

    it("excludes once prop when already loaded by client", async () => {
      const page = await resolve(
        { locale: InertiaRails.once(() => "en"), timezone: "UTC" },
        { visit: { exceptOnce: ["locale"] } },
      );
      expect(page.props.timezone).toBe("UTC");
      expect(page.props).not.toHaveKey("locale");
      expect(page.onceProps).toEqual({ locale: { prop: "locale" } });
    });

    it("resolves a once prop already loaded by the client on a partial reload", async () => {
      const page = await resolve(
        { locale: InertiaRails.once(() => "en"), timezone: "UTC" },
        { visit: { component: true, except: ["timezone"], exceptOnce: ["locale"] } },
      );
      expect(page.props).toEqual({ locale: "en" });
    });

    it("resolves nested once prop on initial load with dot-path metadata", async () => {
      const page = await resolve({ config: { locale: InertiaRails.once(() => "en") } });
      expect(page.props.config.locale).toBe("en");
      expect(page.onceProps).toEqual({ "config.locale": { prop: "config.locale" } });
    });

    it("nested once prop with custom key and dot-path prop reference", async () => {
      const page = await resolve({
        config: { locale: InertiaRails.once({ key: "app-locale" }, () => "en") },
      });
      expect(page.onceProps).toEqual({ "app-locale": { prop: "config.locale" } });
    });

    it("excludes nested once prop when already loaded", async () => {
      const page = await resolve(
        { config: { locale: InertiaRails.once(() => "en"), timezone: "UTC" } },
        { visit: { exceptOnce: ["config.locale"] } },
      );
      expect(page.props.config.timezone).toBe("UTC");
      expect(page.props.config).not.toHaveKey("locale");
      expect(page.onceProps).toEqual({ "config.locale": { prop: "config.locale" } });
    });

    it("nested once metadata collected on exact partial request", async () => {
      const page = await resolvePartial(
        { config: { locale: InertiaRails.once(() => "en") } },
        "config.locale",
      );
      expect(page.props.config.locale).toBe("en");
      expect(page.onceProps).toEqual({ "config.locale": { prop: "config.locale" } });
    });

    it("nested once metadata collected when parent is requested", async () => {
      const page = await resolvePartial(
        { config: { locale: InertiaRails.once(() => "en") } },
        "config",
      );
      expect(page.props.config.locale).toBe("en");
      expect(page.onceProps).toEqual({ "config.locale": { prop: "config.locale" } });
    });
  });

  describe("DeferProp + once", () => {
    it("suppresses deferred metadata when once-prop already loaded (non-partial)", async () => {
      const page = await resolve(
        { posts: InertiaRails.defer({ once: true }, () => []) },
        { visit: { exceptOnce: ["posts"] } },
      );
      expect(page).not.toHaveKey("deferredProps");
    });

    it("includes deferred + once metadata on first load", async () => {
      const page = await resolve({ posts: InertiaRails.defer({ once: true }, () => []) });
      expect(page.deferredProps).toEqual({ default: ["posts"] });
      expect(page.onceProps).toEqual({ posts: { prop: "posts" } });
    });

    it("nested: suppresses deferred metadata when already loaded", async () => {
      const page = await resolve(
        { feed: { posts: InertiaRails.defer({ once: true }, () => []) } },
        { visit: { exceptOnce: ["feed.posts"] } },
      );
      expect(page).not.toHaveKey("deferredProps");
    });

    it("nested: includes deferred + once metadata on first load", async () => {
      const page = await resolve({ feed: { posts: InertiaRails.defer({ once: true }, () => []) } });
      expect(page.deferredProps).toEqual({ default: ["feed.posts"] });
      expect(page.onceProps).toEqual({ "feed.posts": { prop: "feed.posts" } });
    });
  });

  describe("closure returning prop type", () => {
    it("closure returning defer prop is excluded from initial load", async () => {
      let resolved = false;
      const page = await resolve({
        notifications: () =>
          InertiaRails.defer(() => {
            resolved = true;
            return [];
          }),
      });
      expect(page.props).not.toHaveKey("notifications");
      expect(page.deferredProps).toEqual({ default: ["notifications"] });
      expect(resolved).toBe(false);
    });

    it("closure returning defer prop metadata is collected", async () => {
      const page = await resolve({
        notifications: () => InertiaRails.defer({ group: "alerts" }, () => []),
      });
      expect(page.deferredProps).toEqual({ alerts: ["notifications"] });
    });

    it("closure returning merge prop resolves with metadata", async () => {
      const page = await resolve({ posts: () => InertiaRails.merge(() => [{ id: 1 }]) });
      expect(page.props.posts).toEqual([{ id: 1 }]);
      expect(page.mergeProps).toContain("posts");
    });

    it("closure returning once prop resolves with metadata", async () => {
      const page = await resolve({ locale: () => InertiaRails.once(() => "en") });
      expect(page.props.locale).toBe("en");
      expect(page.onceProps).toEqual({ locale: { prop: "locale" } });
    });

    it("closure returning defer + merge prop is excluded with metadata", async () => {
      const page = await resolve({
        posts: () => InertiaRails.defer({ merge: true }, () => [{ id: 1 }]),
      });
      expect(page.props).not.toHaveKey("posts");
      expect(page.deferredProps).toEqual({ default: ["posts"] });
      expect(page.mergeProps).toContain("posts");
    });

    it("closure returning hash with optional prop excluded from initial load", async () => {
      let resolved = false;
      const page = await resolve({
        auth: () => ({
          user: "Jonathan",
          permissions: InertiaRails.optional(() => {
            resolved = true;
            return ["admin"];
          }),
        }),
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("permissions");
      expect(resolved).toBe(false);
    });

    it("closure returning hash with deferred prop excluded from initial load", async () => {
      let resolved = false;
      const page = await resolve({
        auth: () => ({
          user: "Jonathan",
          notifications: InertiaRails.defer(() => {
            resolved = true;
            return [];
          }),
        }),
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("notifications");
      expect(page.deferredProps).toEqual({ default: ["auth.notifications"] });
      expect(resolved).toBe(false);
    });

    it("closure inside nested hash returning defer prop collects metadata", async () => {
      const page = await resolve({
        auth: () => ({
          user: { name: "Jonathan", email: "jonathan@example.com" },
          notifications: InertiaRails.defer({ group: "alerts" }, () => []),
        }),
      });
      expect(page.deferredProps).toEqual({ alerts: ["auth.notifications"] });
    });
  });

  describe("excluded props are not resolved on initial load", () => {
    it("both optional and deferred closures skip execution on initial load", async () => {
      let optionalResolved = false;
      let deferredResolved = false;
      const page = await resolve({
        auth: {
          user: "Jonathan",
          permissions: InertiaRails.optional(() => {
            optionalResolved = true;
            return ["admin"];
          }),
          notifications: InertiaRails.defer(() => {
            deferredResolved = true;
            return [];
          }),
        },
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("permissions");
      expect(page.props.auth).not.toHaveKey("notifications");
      expect(optionalResolved).toBe(false);
      expect(deferredResolved).toBe(false);
    });
  });

  describe("ScrollProp", () => {
    it("nested scroll prop metadata is collected on initial load", async () => {
      const scrollMetadata = {
        pageName: "page",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      };
      const props = {
        feed: { posts: new ScrollProp({ metadata: scrollMetadata }, () => [{ id: 1 }]) },
      };
      const scrollController = (() => {
        const headers = new Map();
        const request = { headers: headers };
        return { request: request };
      })();
      const scrollEvaluator = new PropEvaluator(scrollController as never);
      const resolver = new PropsResolver(props, { evaluator: scrollEvaluator });
      const [resolvedProps, metadata] = await resolver.resolve();
      const page = { props: resolvedProps, ...metadata } as unknown as Json;
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page.scrollProps).toEqual({
        "feed.posts": {
          pageName: "page",
          previousPage: null,
          nextPage: 2,
          currentPage: 1,
          reset: false,
        },
      });
    });

    it("nested scroll prop reset flag is set by reset header", async () => {
      const scrollMetadata = {
        pageName: "page",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      };
      const props = {
        feed: { posts: new ScrollProp({ metadata: scrollMetadata }, () => [{ id: 1 }]) },
      };
      const scrollController = (() => {
        const headers = new Map();
        const request = { headers: headers };
        return { request: request };
      })();
      const scrollEvaluator = new PropEvaluator(scrollController as never);
      const resolver = new PropsResolver(props, {
        evaluator: scrollEvaluator,
        visit: { component: true, only: ["feed.posts"], reset: ["feed.posts"] },
      });
      const [resolvedProps, metadata] = await resolver.resolve();
      const page = { props: resolvedProps, ...metadata } as unknown as Json;
      expect(page.scrollProps["feed.posts"].reset).toBe(true);
    });

    it("nested deferred scroll prop is excluded from initial load with metadata", async () => {
      const scrollMetadata = {
        pageName: "page",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      };
      const props = {
        feed: {
          posts: new ScrollProp({ defer: true, metadata: scrollMetadata }, () => [{ id: 1 }]),
        },
      };
      const scrollController = (() => {
        const headers = new Map();
        const request = { headers: headers };
        return { request: request };
      })();
      const scrollEvaluator = new PropEvaluator(scrollController as never);
      const resolver = new PropsResolver(props, { evaluator: scrollEvaluator });
      const [resolvedProps, metadata] = await resolver.resolve();
      const page = { props: resolvedProps, ...metadata } as unknown as Json;
      expect(page.props).not.toHaveKey("feed");
      expect(page.deferredProps).toEqual({ default: ["feed.posts"] });
    });

    it("nested scroll prop is included on partial request with metadata", async () => {
      const scrollMetadata = {
        pageName: "page",
        previousPage: null,
        nextPage: 2,
        currentPage: 1,
      };
      const props = {
        feed: { posts: new ScrollProp({ metadata: scrollMetadata }, () => [{ id: 1 }]) },
      };
      const scrollController = (() => {
        const headers = new Map();
        const request = { headers: headers };
        return { request: request };
      })();
      const scrollEvaluator = new PropEvaluator(scrollController as never);
      const resolver = new PropsResolver(props, {
        evaluator: scrollEvaluator,
        visit: { component: true, only: ["feed.posts"] },
      });
      const [resolvedProps, metadata] = await resolver.resolve();
      const page = { props: resolvedProps, ...metadata } as unknown as Json;
      expect(page.props.feed.posts).toEqual([{ id: 1 }]);
      expect(page.scrollProps).toEqual({
        "feed.posts": {
          pageName: "page",
          previousPage: null,
          nextPage: 2,
          currentPage: 1,
          reset: false,
        },
      });
    });
  });

  describe("plain values answering prop predicates", () => {
    it("sends them as given rather than as prop types", async () => {
      const record = class {
        declare id: unknown;
        declare deferred: unknown;
        declare once: unknown;
        declare rescue: unknown;
        constructor(
          id: unknown = null,
          deferred: unknown = null,
          once: unknown = null,
          rescue: unknown = null,
        ) {
          this.id = id;
          this.deferred = deferred;
          this.once = once;
          this.rescue = rescue;
        }
        isDeferred() {
          return this.deferred;
        }

        isOnce() {
          return this.once;
        }

        isRescue() {
          return this.rescue;
        }
      };
      const deferred = new record(1, true, false, false);
      const once = new record(2, false, true, false);
      const rescued = new record(3, false, false, true);
      let page = await resolve(
        { deferred: deferred, once: once, rescued: rescued },
        { visit: { exceptOnce: ["once"] } },
      );
      expect(page.props.deferred).toBe(deferred);
      expect(page.props.once).toBe(once);
      expect(page.props.rescued).toBe(rescued);
      page = await resolvePartial({ deferred: deferred, once: once, rescued: rescued }, [
        "deferred",
        "once",
        "rescued",
      ]);
      expect(page.props.deferred).toBe(deferred);
      expect(page.props.once).toBe(once);
      expect(page.props.rescued).toBe(rescued);
    });

    it("sends them as given while DevTools records the props", async () => {
      const record = class {
        declare id: unknown;
        declare deferred: unknown;
        declare once: unknown;
        constructor(id: unknown = null, deferred: unknown = null, once: unknown = null) {
          this.id = id;
          this.deferred = deferred;
          this.once = once;
        }
        isDeferred() {
          return this.deferred;
        }

        isOnce() {
          return this.once;
        }
      };
      const deferred = new record(1, true, false);
      const once = new record(2, false, true);
      const recorder = new (class {
        propResolved() {
          return null;
        }
      })();
      const evaluator = new PropEvaluator({} as never);
      const resolver = new PropsResolver(
        { deferred: deferred, once: once },
        { evaluator: evaluator, visit: { exceptOnce: ["once"] }, recorder: recorder as never },
      );
      const [props] = await resolver.resolve();
      expect(props.deferred).toBe(deferred);
      expect(props.once).toBe(once);
    });
  });

  describe("to_inertia protocol", () => {
    it("resolves object responding to to_inertia", async () => {
      const serializer = {
        toInertia(): unknown {
          return { name: "Jonathan", email: "jon@example.com" };
        },
      };

      const page = await resolve({ user: serializer });
      expect(page.props.user).toEqual({ name: "Jonathan", email: "jon@example.com" });
    });

    it("resolves nested object responding to to_inertia", async () => {
      const serializer = {
        toInertia(): unknown {
          return { name: "Jonathan" };
        },
      };

      const page = await resolve({ auth: { user: serializer } });
      expect(page.props.auth.user).toEqual({ name: "Jonathan" });
    });

    it("does not call to_inertia on objects a partial reload skips", async () => {
      const serializer = {
        toInertia(): unknown {
          throw new RuntimeError("called");
        },
      };

      const page = await resolvePartial({ user: serializer, locale: "en" }, "locale");
      expect(page.props).toEqual({ locale: "en" });
    });

    it("resolves to_inertia object with prop types inside", async () => {
      const serializer = {
        toInertia(): unknown {
          return { user: "Jonathan", permissions: InertiaRails.optional(() => ["admin"]) };
        },
      };

      const page = await resolve({ auth: serializer });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("permissions");
    });

    it("resolves to_inertia object with prop types on partial request", async () => {
      const serializer = {
        toInertia(): unknown {
          return { user: "Jonathan", permissions: InertiaRails.optional(() => ["manage-users"]) };
        },
      };

      const page = await resolvePartial({ auth: serializer }, "auth.permissions");
      expect(page.props.auth).not.toHaveKey("user");
      expect(page.props.auth.permissions).toEqual(["manage-users"]);
    });

    describe("wherever the serializer sits", () => {
      const serializer = class {
        secret: string;
        name: string;
        constructor(name: string) {
          this.secret = "hunter2";
          this.name = name;
        }

        toInertia() {
          return { name: this.name };
        }
      };
      it("resolves one returned from a closure", async () => {
        const user = new serializer("Jonathan");
        const page = await resolve({ user: () => user });
        expect(page.props.user).toEqual({ name: "Jonathan" });
      });

      it("resolves one returned from a prop type", async () => {
        const user = new serializer("Jonathan");
        const page = await resolve({ user: InertiaRails.always(() => user) });
        expect(page.props.user).toEqual({ name: "Jonathan" });
      });

      it("preserves direct serializer results returned from a prop type outside partial selection", async () => {
        const user = {
          toInertia(): unknown {
            return { name: "Jonathan", count: () => 2 };
          },
        };

        const page = await resolvePartial({ user: InertiaRails.always(() => user) }, "other");
        expect(page.props.user).toEqual({ name: "Jonathan", count: 2 });
      });

      for (const selection of [{ only: ["other"] }, { except: ["auth"] }]) {
        it(`sends an always prop whole when the partial reload skips it for ${selection}`, async () => {
          const user = new serializer("Jonathan");
          const props = {
            other: "public",
            auth: InertiaRails.always(() => ({
              user: user,
              extra: InertiaRails.optional(() => 1),
              posts: InertiaRails.merge(() => [2]),
              count: () => 3,
            })),
          };
          const page = await resolve(props, { visit: { component: true, ...selection } });
          expect(page.props.auth).toEqual({
            user: { name: "Jonathan" },
            extra: 1,
            posts: [2],
            count: 3,
          });
          expect(page).not.toHaveKey("mergeProps");
        });
      }

      it("sends every element of an always prop the partial reload skips", async () => {
        const jonathan = new serializer("Jonathan");
        const brandon = new serializer("Brandon");
        const page = await resolvePartial(
          {
            other: "public",
            users: InertiaRails.always(() => [
              jonathan,
              InertiaRails.optional(() => 1),
              InertiaRails.merge(() => [2]),
              () => 3,
              InertiaRails.always(() => brandon),
            ]),
          },
          "other",
        );
        expect(page.props.users).toEqual([{ name: "Jonathan" }, 1, [2], 3, { name: "Brandon" }]);
        expect(page).not.toHaveKey("mergeProps");
      });

      it("sends an always prop whole when the partial reload names keys inside it", async () => {
        const user = new serializer("Jonathan");
        const page = await resolvePartial(
          {
            auth: InertiaRails.always(() => ({
              user: user,
              posts: InertiaRails.merge(() => [1]),
              tags: InertiaRails.merge(() => [2]),
            })),
          },
          "auth.posts",
        );
        expect(page.props).toEqual({ auth: { user: { name: "Jonathan" }, posts: [1], tags: [2] } });
        expect(page.mergeProps).toEqual(["auth.posts"]);
      });

      it("resolves ones inside an array, directly or from a closure", async () => {
        const brandon = new serializer("Brandon");
        const page = await resolve({ users: [new serializer("Jonathan"), () => brandon] });
        expect(page.props.users).toEqual([{ name: "Jonathan" }, { name: "Brandon" }]);
      });

      it("resolves closures inside one returned from a closure", async () => {
        const lazy = {
          toInertia(): unknown {
            return { user: "Jonathan", count: () => 2 };
          },
        };

        const page = await resolve({ auth: () => lazy });
        expect(page.props.auth).toEqual({ user: "Jonathan", count: 2 });
      });

      it("rescues an error raised by one a deferred prop returned", async () => {
        const broken = {
          toInertia(): unknown {
            throw new RuntimeError("boom");
          },
        };

        const page = await resolvePartial(
          { stats: InertiaRails.defer({ rescue: true }, () => broken) },
          "stats",
        );
        expect(page.props).not.toHaveKey("stats");
        expect(page.rescuedProps).toEqual(["stats"]);
      });
    });
  });

  describe("partial request filtering", () => {
    it("matches dotted literal keys and honors except below a selected ancestor", async () => {
      const props = {
        report: { "sales.by_region": [{ id: 1, cost: 10 }], "sales.total": 10, salesperson: 7 },
      };
      const page = await resolvePartial(props, "report.sales", {
        except: ["report.sales.by_region.0.cost"],
      });
      expect(page.props).toEqual({ report: { "sales.by_region": [{ id: 1 }], "sales.total": 10 } });
    });

    it("keeps empty path segments and distinguishes a numeric string from an array index", async () => {
      const props = { rows: [{ "": { name: "Ada" }, "01": 3 }], names: { "01": 1, "1": 2 } };
      expect((await resolvePartial(props, "rows.0..name", "names.01")).props).toEqual({
        rows: [{ "": { name: "Ada" } }],
        names: { "01": 1 },
      });
      expect((await resolvePartial(props, "rows.00")).props.rows).toEqual([{}]);
    });

    it("excludes props not in partial-data header", async () => {
      const page = await resolvePartial({ name: "Jonathan", email: "jon@example.com" }, "name");
      expect(page.props.name).toBe("Jonathan");
      expect(page.props).not.toHaveKey("email");
    });

    it("excludes nested props containing arrays when parent is not requested", async () => {
      const page = await resolvePartial(
        { name: "Jonathan", user: { name: "Jonathon", tags: ["ruby", "rails"] } },
        "name",
      );
      expect(page.props.name).toBe("Jonathan");
      expect(page.props).not.toHaveKey("user");
    });

    it("excludes nested always props when parent is not requested", async () => {
      const page = await resolvePartial(
        {
          name: "Jonathan",
          user: { name: "Jonathon", errors: InertiaRails.always(() => ({ name: "required" })) },
        },
        "name",
      );
      expect(page.props.name).toBe("Jonathan");
      expect(page.props).not.toHaveKey("user");
    });

    it("excludes props via except header", async () => {
      const page = await resolve(
        { auth: { user: "Jonathan", token: "secret" } },
        { visit: { component: true, only: ["auth"], except: ["auth.token"] } },
      );
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("token");
    });

    it("except header for parent suppresses all nested props", async () => {
      const page = await resolve(
        { feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) }, other: "value" },
        { visit: { component: true, only: ["feed", "other"], except: ["feed"] } },
      );
      expect(page.props).not.toHaveKey("feed");
      expect(page.props.other).toBe("value");
      expect(page).not.toHaveKey("mergeProps");
    });

    it("partial request for parent resolves all nested prop types with dot-path metadata", async () => {
      const page = await resolvePartial(
        {
          dashboard: {
            stats: "visible",
            feed: InertiaRails.merge(() => [{ id: 1 }]),
            notifications: InertiaRails.defer(() => ["msg"]),
            settings: InertiaRails.optional(() => ({ theme: "dark" })),
            locale: InertiaRails.once(() => "en"),
          },
        },
        "dashboard",
      );
      expect(page.props.dashboard.stats).toBe("visible");
      expect(page.props.dashboard.feed).toEqual([{ id: 1 }]);
      expect(page.props.dashboard.notifications).toEqual(["msg"]);
      expect(page.props.dashboard.settings).toEqual({ theme: "dark" });
      expect(page.props.dashboard.locale).toBe("en");
      expect(page.mergeProps).toContain("dashboard.feed");
      expect(page.onceProps).toEqual({ "dashboard.locale": { prop: "dashboard.locale" } });
      expect(page).not.toHaveKey("deferredProps");
    });

    it("except header suppresses nested merge metadata", async () => {
      const page = await resolve(
        {
          feed: {
            posts: InertiaRails.merge(() => [{ id: 1 }]),
            comments: InertiaRails.merge(() => [{ id: 2 }]),
          },
        },
        {
          visit: { component: true, only: ["feed.posts", "feed.comments"], except: ["feed.posts"] },
        },
      );
      expect(page.props.feed).not.toHaveKey("posts");
      expect(page.props.feed.comments).toEqual([{ id: 2 }]);
      expect(page.mergeProps).toEqual(["feed.comments"]);
    });
  });

  describe("non-partial Inertia request", () => {
    it("behaves like initial load for nested prop types with dot-path metadata", async () => {
      const page = await resolve({
        dashboard: {
          stats: "visible",
          feed: InertiaRails.merge(() => [{ id: 1 }]),
          notifications: InertiaRails.defer(() => []),
          settings: InertiaRails.optional(() => []),
        },
      });
      expect(page.props.dashboard.stats).toBe("visible");
      expect(page.props.dashboard.feed).toEqual([{ id: 1 }]);
      expect(page.props.dashboard).not.toHaveKey("notifications");
      expect(page.props.dashboard).not.toHaveKey("settings");
      expect(page.mergeProps).toContain("dashboard.feed");
      expect(page.deferredProps).toEqual({ default: ["dashboard.notifications"] });
    });
  });

  describe("multiple nested prop types", () => {
    it("handles all types together with dot-path metadata", async () => {
      const page = await resolve({
        dashboard: {
          stats: "visible",
          feed: InertiaRails.merge(() => [{ id: 1 }]),
          notifications: InertiaRails.defer(() => []),
          settings: InertiaRails.optional(() => []),
          locale: InertiaRails.once(() => "en"),
        },
      });
      expect(page.props.dashboard.stats).toBe("visible");
      expect(page.props.dashboard.feed).toEqual([{ id: 1 }]);
      expect(page.props.dashboard.locale).toBe("en");
      expect(page.props.dashboard).not.toHaveKey("notifications");
      expect(page.props.dashboard).not.toHaveKey("settings");
      expect(page.mergeProps).toContain("dashboard.feed");
      expect(page.deferredProps).toEqual({ default: ["dashboard.notifications"] });
      expect(page.onceProps).toEqual({ "dashboard.locale": { prop: "dashboard.locale" } });
    });

    it("deeply nested merge prop uses full dot-path", async () => {
      const page = await resolve({
        app: { feed: { posts: InertiaRails.merge(() => [{ id: 1 }]) } },
      });
      expect(page.mergeProps).toContain("app.feed.posts");
    });
  });

  describe("dot-notation key expansion", () => {
    it("expands dot-notation key into nested hash", async () => {
      const page = await resolve({ "auth.user": "Jonathan" });
      expect(page.props.auth.user).toBe("Jonathan");
    });

    it("merges dot-notation key with existing nested hash", async () => {
      const page = await resolve({ auth: { user: "Jonathan" }, "auth.admin": true });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth.admin).toBe(true);
    });

    it("deeply nested dot-notation key", async () => {
      const page = await resolve({ "app.auth.user.name": "Jonathan" });
      expect(page.props.app.auth.user.name).toBe("Jonathan");
    });

    it("dot-notation key with prop type", async () => {
      const page = await resolve({
        "auth.notifications": InertiaRails.defer(() => ["msg"]),
        "auth.user": "Jonathan",
      });
      expect(page.props.auth.user).toBe("Jonathan");
      expect(page.props.auth).not.toHaveKey("notifications");
      expect(isPresent(page.deferredProps)).toBeTruthy();
    });

    it("dot-notation key with closure", async () => {
      const page = await resolve({ "auth.user": () => "Jonathan" });
      expect(page.props.auth.user).toBe("Jonathan");
    });

    it("does not call a closure that a dot-notation key extends when the partial reload skips it", async () => {
      let called = false;
      const props = {
        auth: () => {
          called = true;
        },
        "auth.user": "Jonathan",
        other: 1,
      };
      expect((await resolvePartial(props, "other")).props).toEqual({ other: 1 });
      expect(called).toBe(false);
    });

    it("merges a dot-notation key into what a closure returned by a closure holds", async () => {
      const page = await resolve({ auth: () => () => ({ id: 1 }), "auth.name": "Jonathan" });
      expect(page.props).toEqual({ auth: { id: 1, name: "Jonathan" } });
    });

    it("lets a dot-notation key replace an earlier parent that is not a hash", async () => {
      expect((await resolve({ auth: "guest", "auth.user": "Jonathan" })).props).toEqual({
        auth: { user: "Jonathan" },
      });
      expect(
        (await resolve({ auth: InertiaRails.optional(() => 1), "auth.user": "Jonathan" })).props,
      ).toEqual({ auth: { user: "Jonathan" } });
    });

    it("keeps a later parent that is not a hash over an earlier dot-notation key", async () => {
      expect((await resolve({ "auth.user": "Jonathan", auth: "guest" })).props).toEqual({
        auth: "guest",
      });
    });

    it("writes a dot-notation key over the same key given as a String", async () => {
      const page = await resolve({ user: { name: "old", id: 1 }, "user.name": "Jonathan" });
      expect(page.props).toEqual({ user: { name: "Jonathan", id: 1 } });
    });

    it("dot-notation prop merges when parent is a closure", async () => {
      const page = await resolve({
        auth: () => ({ user: { name: "Jonathan", email: "jonathan@example.com" } }),
        "auth.user.permissions": () => ["edit-posts", "delete-posts"],
      });
      expect(page.props.auth.user.name).toBe("Jonathan");
      expect(page.props.auth.user.email).toBe("jonathan@example.com");
      expect(page.props.auth.user.permissions).toEqual(["edit-posts", "delete-posts"]);
    });

    describe("that comes before its parent key", () => {
      it("is written into what a parent closure returns, as when it comes after", async () => {
        const user = () => ({ id: 1 });
        expect((await resolve({ "user.name": "Jonathan", user: user })).props).toEqual({
          user: { id: 1, name: "Jonathan" },
        });
        expect((await resolve({ user: user, "user.name": "Jonathan" })).props).toEqual({
          user: { id: 1, name: "Jonathan" },
        });
      });

      it("gives the same props in the same key order as when it comes after", async () => {
        const serializer = {
          toInertia(): unknown {
            return { id: 3 };
          },
        };

        const dotted = {
          "auth.user.name": "Jonathan",
          "auth.can": () => true,
          "auth.secret": InertiaRails.optional(() => "hidden"),
          "team.name": "Core",
          "owner.name": "Brandon",
          "settings.theme": "dark",
        };
        const parents = {
          auth: () => ({ user: () => ({ id: 1 }) }),
          team: { id: 2 },
          owner: serializer,
          settings: () => ({ locale: "en" }),
        };
        const before = await resolve({ ...dotted, ...parents });
        const after = await resolve({ ...parents, ...dotted });
        expect(after.props).toEqual({
          auth: { user: { id: 1, name: "Jonathan" }, can: true },
          team: { id: 2, name: "Core" },
          owner: { id: 3, name: "Brandon" },
          settings: { locale: "en", theme: "dark" },
        });
        expect(ActiveSupportJSON.encode(before.props)).toEqual(
          ActiveSupportJSON.encode(after.props),
        );
      });

      it("is kept below a nested hash of its parent", async () => {
        const page = await resolve({ "auth.user.name": "Jonathan", auth: { user: { id: 1 } } });
        expect(page.props).toEqual({ auth: { user: { id: 1, name: "Jonathan" } } });
      });

      it("resolves on a partial reload", async () => {
        const props = {
          "user.name": "Jon",
          "user.email": InertiaRails.optional(() => "jon@x.io"),
          user: () => ({ id: 1 }),
        };
        expect((await resolvePartial(props, "user.email")).props).toEqual({
          user: { email: "jon@x.io" },
        });
        expect((await resolvePartial(props, "user")).props).toEqual({
          user: { id: 1, name: "Jon", email: "jon@x.io" },
        });
      });

      it("evaluates a parent closure once", async () => {
        let calls = 0;
        const page = await resolve({
          "user.name": "Jonathan",
          "user.admin": true,
          user: () => ({ id: (calls += 1) }),
        });
        expect(page.props).toEqual({ user: { id: 1, name: "Jonathan", admin: true } });
        expect(calls).toBe(1);
      });

      it("leaves the parent value itself untouched", async () => {
        const user = Object.freeze({ id: 1 });
        const returned = { id: 2 };
        const page = await resolve({
          "user.name": "Jonathan",
          "owner.name": "Brandon",
          user: user,
          owner: () => returned,
        });
        expect(page.props).toEqual({
          user: { id: 1, name: "Jonathan" },
          owner: { id: 2, name: "Brandon" },
        });
        expect(returned).toEqual({ id: 2 });
      });
    });

    describe("that sets the same key as its parent", () => {
      it("lets the one that comes last win, so page props win over shared dot-notation keys", async () => {
        const page = { auth: { user: "page" } };
        expect((await resolve({ "auth.user": "shared", auth: { user: "page" } })).props).toEqual(
          page,
        );
        expect(
          (await resolve({ "auth.user": "shared", auth: () => ({ user: "page" }) })).props,
        ).toEqual(page);
        expect((await resolve({ auth: { user: "shared" }, "auth.user": "page" })).props).toEqual(
          page,
        );
        expect(
          (await resolve({ auth: () => ({ user: "shared" }), "auth.user": "page" })).props,
        ).toEqual(page);
      });

      it("lets a nil value the parent sets last win", async () => {
        const page = await resolve({
          "auth.user": "shared",
          "auth.team.name": "shared",
          auth: { user: null, team: null },
        });
        expect(page.props).toEqual({ auth: { user: null, team: null } });
      });

      // PERMANENT-SKIP: a JS object has one key type, so a Symbol and a String key are the same key
      it.skip("keeps the later of a parent given as a Symbol and as a String, with a dot-notation key between them", () => {});
    });

    describe("with a parent that is not a hash", () => {
      it("is replaced by a parent that comes last", async () => {
        expect((await resolve({ "auth.user": "shared", auth: null })).props).toEqual({
          auth: null,
        });
        expect((await resolve({ "auth.user": "shared", auth: () => null })).props).toEqual({
          auth: null,
        });
        expect((await resolve({ "auth.user": "shared", auth: "page" })).props).toEqual({
          auth: "page",
        });
      });

      it("is replaced by a prop type that comes last", async () => {
        const props = { "auth.user": "shared", auth: InertiaRails.optional(() => "page") };
        expect((await resolve(props)).props).toEqual({});
        expect((await resolvePartial(props, "auth")).props).toEqual({ auth: "page" });
      });

      it("builds a hash over a nil or false parent that comes first", async () => {
        expect((await resolve({ auth: null, "auth.can": true })).props).toEqual({
          auth: { can: true },
        });
        expect((await resolve({ auth: false, "auth.can": true })).props).toEqual({
          auth: { can: true },
        });
        expect((await resolve({ auth: () => {}, "auth.can": true })).props).toEqual({
          auth: { can: true },
        });
      });
    });
  });

  describe("AlwaysProp errors", () => {
    it("resolves AlwaysProp errors", async () => {
      const page = await resolve({
        name: "Jon",
        errors: InertiaRails.always(() => ({ email: "required" })),
      });
      expect(page.props.errors).toEqual({ email: "required" });
    });

    it("includes AlwaysProp errors on partial request even when not requested", async () => {
      const page = await resolvePartial(
        { name: "Jon", errors: InertiaRails.always(() => ({ email: "required" })) },
        "name",
      );
      expect(page.props.name).toBe("Jon");
      expect(page.props.errors).toEqual({ email: "required" });
    });
  });
});
