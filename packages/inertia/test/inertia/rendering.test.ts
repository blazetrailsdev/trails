import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Controller } from "../../lib/base-prop.js";
import { InertiaRails, Renderer, type Page } from "../../lib/index.js";
import { integrationSession, type Session, parsedBody } from "../test-helper.js";
import { varyHeaderWithoutTrailsAdditions } from "../support/helper-module.js";
import { ActionController } from "@blazetrails/actionpack";
import { ActiveSupportJSON, MemoryStore } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "../dummy/app/controllers/application-controller.js";
import { InertiaRenderTestController } from "../dummy/app/controllers/inertia-render-test-controller.js";

describe("rendering inertia views", () => {
  let t: Session;
  beforeEach(() => {
    t = integrationSession();
  });
  describe("first load", () => {
    describe("with props", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.propsPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { name: "Brandon", sport: "hockey" },
          },
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with view data", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.viewDataPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });

      it("is expected to include({ name: 'Brian', sport: 'basketball' }.to_json)", async () => {
        await t.get(t.viewDataPath());
        expect(t.response.body).toContain(
          ActiveSupportJSON.encode({ name: "Brian", sport: "basketball" }),
        );
      });
    });

    describe("with no data", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.componentPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    it("has the proper status code", async () => {
      await t.get(t.componentPath());
      expect(t.response.status).toBe(200);
    });

    it("exposes the component name to the layout", async () => {
      await t.get(t.componentPath());
      expect(t.response.body).toContain('<meta name="inertia-component" content="TestComponent">');
    });

    describe("headers", () => {
      describe("when no other Vary header is present", () => {
        it("has the proper headers", async () => {
          await t.get(t.componentPath());
          expect(t.response.headers.get("X-Inertia")).toBeNil();
          expect(varyHeaderWithoutTrailsAdditions(t)).toBe("X-Inertia");
          expect(t.response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
        });
      });

      describe("when another Vary header is present", () => {
        it("has the proper headers", async () => {
          await t.get(t.varyHeaderPath());
          expect(t.response.headers.get("X-Inertia")).toBeNil();
          expect(varyHeaderWithoutTrailsAdditions(t)).toBe("Accept-Language, X-Inertia");
          expect(t.response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
        });
      });

      describe("when X-Inertia is already in the Vary header", () => {
        it("does not duplicate it", async () => {
          await t.get(t.varyHeaderWithInertiaPath());
          expect(varyHeaderWithoutTrailsAdditions(t)).toBe("Accept-Language, X-Inertia");
        });
      });
    });

    describe("via an inertia route", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.inertiaRoutePath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });

      describe("with non html format", () => {
        it("raises UnknownFormat error", async () => {
          await t.get(t.inertiaRoutePath());
          await expect(async () => {
            await t.get("/inertia_route.json");
          }).rejects.toThrow(ActionController.UnknownFormat);
        });
      });
    });

    describe("via a resource inertia route", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.inertiaRouteItemPath({ id: 1 }));
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("inertia route defaults", () => {
      function routeDefaults(name: string) {
        return [...Trails.application!.routes().routes()].find((route) => route.name === name)!
          .defaults;
      }

      it("does not leak the route-to-component pair into the route defaults", () => {
        expect(routeDefaults("inertia_route")).toEqual({ component: "TestComponent" });
      });

      it("preserves the component when user defaults are given", () => {
        expect(routeDefaults("inertia_route_with_defaults")).toEqual({
          category: "static",
          component: "TestComponent",
        });
      });
    });

    describe("via an inertia route with props", () => {
      it("renders the static props", async () => {
        await t.get(t.inertiaRouteWithPropsPath(), { headers: { "X-Inertia": true } });
        expect(parsedBody(t).props).toInclude({ title: "Static Page" });
      });
    });

    describe("via a multi-pair inertia route", () => {
      describe("with the first pair", () => {
        it("is expected to include inertia_div(page)", async () => {
          await t.get(t.inertiaMultiRouteAPath());
          const controller = applicationController(t);
          const page = await rendererPage("MultiA", controller, t.request, t.response, () => "");
          expect(t.response.body).toContain(inertiaDiv(page));
        });
      });

      describe("with the second pair", () => {
        it("is expected to include inertia_div(page)", async () => {
          await t.get(t.inertiaMultiRouteBPath());
          const controller = applicationController(t);
          const page = await rendererPage("MultiB", controller, t.request, t.response, () => "");
          expect(t.response.body).toContain(inertiaDiv(page));
        });
      });
    });

    describe("via a scoped inertia route", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.scopedInertiaRoutePath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("via a namespaced inertia route", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.namespacedInertiaRoutePath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a default component", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.inertiaRouteWithDefaultComponentPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "inertia_route_with_default_component",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a default component resource", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.itemInertiaRouteWithDefaultComponentPath({ item_id: 1 }));
        const controller = applicationController(t);
        const page = await rendererPage(
          "items/inertia_route_with_default_component",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a default component resource on member", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.inertiaRouteWithDefaultComponentOnMemberItemPath({ id: 1 }));
        const controller = applicationController(t);
        const page = await rendererPage(
          "items/inertia_route_with_default_component_on_member",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a default component resource on collection", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.inertiaRouteWithDefaultComponentOnCollectionItemsPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "items/inertia_route_with_default_component_on_collection",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a default component resource & scoped", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.scopedItemInertiaRouteWithDefaultComponentPath({ item_id: 1 }));
        const controller = applicationController(t);
        const page = await rendererPage(
          "items/inertia_route_with_default_component",
          controller,
          t.request,
          t.response,
          () => "",
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });
  });

  describe("subsequent requests", () => {
    it("is expected to eq page.to_json", async () => {
      const headers = { "X-Inertia": true };
      await t.get(t.propsPath(), { headers: headers });
      const controller = applicationController(t);
      const page = await rendererPage(
        "TestComponent",
        controller,
        t.request,
        t.response,
        () => "",
        {
          props: { name: "Brandon", sport: "hockey" },
        },
      );
      expect(t.response.body).toEqual(ActiveSupportJSON.encode(page));
    });

    it("has the proper headers", async () => {
      const headers = { "X-Inertia": true };
      await t.get(t.propsPath(), { headers: headers });
      expect(t.response.headers.get("X-Inertia")).toBe("true");
      expect(varyHeaderWithoutTrailsAdditions(t)).toBe("X-Inertia");
      expect(t.response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    });

    it("has the proper body", async () => {
      const headers = { "X-Inertia": true };
      await t.get(t.propsPath(), { headers: headers });
      expect(parsedBody(t)).toInclude({ url: "/props" });
    });

    it("has the proper status code", async () => {
      const headers = { "X-Inertia": true };
      await t.get(t.propsPath(), { headers: headers });
      expect(t.response.status).toBe(200);
    });
  });

  describe("subsequent requests with HTML characters in props", () => {
    async function visit() {
      return await t.get(t.htmlPropsPath(), { headers: { "X-Inertia": true } });
    }

    it("returns the props unchanged", async () => {
      await visit();
      expect(parsedBody(t).props).toEqual({ name: "<b>Fish & Chips</b>" });
    });

    describe("when the app escapes JSON responses", () => {
      it("is expected to include escaped_name", async () => {
        vi.spyOn(
          InertiaRenderTestController as unknown as { isEscapeJsonResponses: boolean },
          "isEscapeJsonResponses",
          "get",
        ).mockReturnValue(true);
        await visit();
        const escapedName = "\\u003cb\\u003eFish \\u0026 Chips\\u003c/b\\u003e";
        expect(t.response.body).toContain(escapedName);
      });
    });

    describe("when the app does not escape JSON responses", () => {
      it("is expected to include '<b>Fish & Chips</b>'", async () => {
        vi.spyOn(
          InertiaRenderTestController as unknown as { isEscapeJsonResponses: boolean },
          "isEscapeJsonResponses",
          "get",
        ).mockReturnValue(false);
        await visit();
        expect(t.response.body).toContain("<b>Fish & Chips</b>");
      });

      it("is expected not to include escaped_name", async () => {
        vi.spyOn(
          InertiaRenderTestController as unknown as { isEscapeJsonResponses: boolean },
          "isEscapeJsonResponses",
          "get",
        ).mockReturnValue(false);
        await visit();
        const escapedName = "\\u003cb\\u003eFish \\u0026 Chips\\u003c/b\\u003e";
        expect(t.response.body).not.toContain(escapedName);
      });
    });
  });

  describe("with an object that responds to to_inertia as props", () => {
    it("renders the props it returns", async () => {
      await t.get(t.serializerPropsPath(), { headers: { "X-Inertia": true } });
      expect(parsedBody(t).props).toInclude({ count: 1, course: { title: "Ruby" } });
    });
  });

  describe("with serializers nested in prop type results", () => {
    it("projects nested hashes and arrays on the initial request without exposing internal fields", async () => {
      await t.get(t.nestedSerializerPropsPath(), { headers: { "X-Inertia": true } });
      const user = { name: "Ada" };
      const alwaysProp = { user: user, users: [user] };
      expect(parsedBody(t).props).toEqual({
        direct: { user: user },
        always: alwaysProp,
        once: [{ user: user, evaluations: 1 }],
        merged: [{ user: user }],
      });
      expect(parsedBody(t).onceProps).toEqual({ once: { prop: "once" } });
      expect(parsedBody(t).mergeProps).toEqual(["merged"]);
      expect(parsedBody(t).deferredProps).toEqual({
        default: ["deferred", "filtered", "rescuable", "late_hash", "late_array"],
      });
    });

    it("does not embed internal serializer fields in the initial HTML page", async () => {
      await t.get(t.nestedSerializerPropsPath());
      expect(t.response.status).toBe(200);
      expect(t.response.body).toContain("Ada");
      expect(t.response.body).not.toContain("password_digest");
    });

    it("projects deferred and optional serializers on a partial request", async () => {
      await t.get(t.nestedSerializerPropsPath(), {
        headers: {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "deferred,optional",
        },
      });
      const user = { name: "Ada" };
      const alwaysProp = { user: user, users: [user] };
      expect(parsedBody(t).props).toEqual({
        always: alwaysProp,
        deferred: { users: [user] },
        optional: { user: user },
      });
      expect(parsedBody(t).deferredProps).toBeNil();
    });

    it("does not evaluate an unrequested child of a deferred prop", async () => {
      await t.get(t.nestedSerializerPropsPath(), {
        headers: {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "filtered.user",
        },
      });
      const user = { name: "Ada" };
      const alwaysProp = { user: user, users: [user] };
      expect(parsedBody(t).props).toEqual({ always: alwaysProp, filtered: { user: user } });
    });

    it("honors an except filter within a deferred prop", async () => {
      await t.get(t.nestedSerializerPropsPath(), {
        headers: {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "filtered",
          "X-Inertia-Partial-Except": "filtered.ignored",
        },
      });
      const user = { name: "Ada" };
      const alwaysProp = { user: user, users: [user] };
      expect(parsedBody(t).props).toEqual({ always: alwaysProp, filtered: { user: user } });
    });

    it("rescues an error from a nested serializer within a deferred prop", async () => {
      await t.get(t.nestedSerializerPropsPath(), {
        headers: {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "rescuable",
        },
      });
      const user = { name: "Ada" };
      const alwaysProp = { user: user, users: [user] };
      expect(parsedBody(t).props).toEqual({ always: alwaysProp });
      expect(parsedBody(t).rescuedProps).toEqual(["rescuable"]);
    });

    for (const prop of ["late_hash", "late_array"]) {
      it(`rescues a late serialization error beside a nested serializer in ${prop}`, async () => {
        await t.get(t.nestedSerializerPropsPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Partial-Component": "TestComponent",
            "X-Inertia-Partial-Data": prop,
          },
        });
        const user = { name: "Ada" };
        expect(parsedBody(t).props).toEqual({ always: { user, users: [user] } });
        expect(parsedBody(t).rescuedProps).toEqual([prop]);
      });
    }

    it("uses fresh serializer projections on consecutive requests", async () => {
      await t.get(t.nestedSerializerPropsPath(), {
        params: { viewer: "Ada" },
        headers: { "X-Inertia": true },
      });
      const user = { name: "Ada" };
      const alwaysProp = { user: user, users: [user] };
      expect(parsedBody(t).props.always).toEqual(alwaysProp);
      await t.get(t.nestedSerializerPropsPath(), {
        params: { viewer: "Bob" },
        headers: { "X-Inertia": true },
      });
      expect(parsedBody(t).props.always).toEqual({
        user: { name: "Bob" },
        users: [{ name: "Bob" }],
      });
      expect(t.response.body).not.toInclude("Ada", "password_digest");
    });
  });

  describe("partial rendering", () => {
    describe("with the correct partial component header", () => {
      it("is expected to eq page.to_json", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.propsPath(), { headers: headers });
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { sport: "hockey" },
          },
        );
        expect(t.response.body).toEqual(ActiveSupportJSON.encode(page));
      });

      it("is expected to include('hockey')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.propsPath(), { headers: headers });
        expect(t.response.body).toContain("hockey");
      });
    });

    describe("with a non matching partial component header", () => {
      it("is expected not to eq page.to_json", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        headers["X-Inertia-Partial-Component"] = "NotTheTestComponent";
        await t.get(t.propsPath(), { headers: headers });
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { sport: "hockey" },
          },
        );
        expect(t.response.body).not.toEqual(ActiveSupportJSON.encode(page));
      });

      it("includes all of the props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        headers["X-Inertia-Partial-Component"] = "NotTheTestComponent";
        await t.get(t.propsPath(), { headers: headers });
        expect(t.response.body).toContain("Brandon");
      });
    });

    describe("with dot notation", () => {
      it("only renders the dot notated props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data":
            "nested.first,nested.deeply_nested.second,nested.deeply_nested.what_about_nil,nested.deeply_nested.what_about_empty_hash",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.deeplyNestedPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          nested: {
            first: "first nested param",
            deeply_nested: {
              second: false,
              what_about_nil: null,
              what_about_empty_hash: {},
              deeply_nested_always: "deeply nested always prop",
            },
          },
        });
      });
    });

    describe("with both partial and except dot notation", () => {
      it("renders the partial data and excludes the excepted data", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "optional,nested.deeply_nested",
          "X-Inertia-Partial-Except": "nested.deeply_nested.first",
        };
        await t.get(t.deeplyNestedPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          optional: "optional param",
          nested: {
            deeply_nested: {
              second: false,
              what_about_nil: null,
              what_about_empty_hash: {},
              deeply_nested_always: "deeply nested always prop",
              deeply_nested_optional: "deeply nested optional prop",
            },
          },
        });
      });
    });

    describe("with partial data that includes and excludes the same prop and tries to exclude an always prop", () => {
      it("excludes everything but top-level Always props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "optional",
          "X-Inertia-Partial-Except": "optional,always",
        };
        await t.get(t.deeplyNestedPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({ always: "always prop" });
      });
    });

    describe("with only props that target transformed data", () => {
      it("resolves the closure and includes only the requested child", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Data": "nested.evaluated.first",
        };
        await t.get(t.deeplyNestedPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          nested: { evaluated: { first: "first evaluated nested param" } },
        });
      });
    });

    describe("with except props that target transformed data", () => {
      it("renders the evaluated prop without the excluded child", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Partial-Except": "nested.evaluated.first",
        };
        await t.get(t.deeplyNestedPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          flat: "flat param",
          optional: "optional param",
          nested_optional: { first: "first nested optional param" },
          nested: {
            first: "first nested param",
            second: "second nested param",
            evaluated: { second: "second evaluated nested param" },
            deeply_nested: {
              first: "first deeply nested param",
              second: false,
              what_about_nil: null,
              what_about_empty_hash: {},
              deeply_nested_always: "deeply nested always prop",
              deeply_nested_optional: "deeply nested optional prop",
            },
          },
        });
      });
    });
  });

  describe("partial except rendering", () => {
    it("returns listed props without excepted", async () => {
      const headers = {
        "X-Inertia": true,
        "X-Inertia-Partial-Data": "nested,nested_optional",
        "X-Inertia-Partial-Except": "nested",
        "X-Inertia-Partial-Component": "TestComponent",
      };
      await t.get(t.exceptPropsPath(), { headers: headers });
      expect(parsedBody(t).props).toEqual({
        always: "always prop",
        nested_optional: { first: "first nested optional param" },
      });
    });

    describe("when except without X-Inertia-Partial-Data", () => {
      it("returns all regular and partial props except excepted", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Except": "nested",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.exceptPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          flat: "flat param",
          optional: "optional param",
          always: "always prop",
          nested_optional: { first: "first nested optional param" },
        });
      });
    });

    describe("when except always prop", () => {
      it("returns always prop anyway", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "nested_optional",
          "X-Inertia-Partial-Except": "always_prop",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.exceptPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          nested_optional: { first: "first nested optional param" },
        });
      });
    });

    describe("when except unknown prop", () => {
      it("returns props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "nested_optional",
          "X-Inertia-Partial-Except": "unknown",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.exceptPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          nested_optional: { first: "first nested optional param" },
        });
      });
    });

    describe("when excludes with dot notation", () => {
      it("works with dot notation inside what a prop type returns too", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "nested,nested_optional",
          "X-Inertia-Partial-Except": "nested.first,nested_optional.first",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.exceptPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          always: "always prop",
          nested: { second: "second nested param" },
        });
      });
    });
  });

  describe("lazy prop rendering", () => {
    describe("on first load", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.lazyPropsPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { name: "Brian" },
          },
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a partial reload", () => {
      it("is expected to eq page.to_json", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport,level",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.lazyPropsPath(), { headers: headers });
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { sport: "basketball", level: "worse than he believes", grit: "intense" },
          },
        );
        expect(t.response.body).toEqual(ActiveSupportJSON.encode(page));
      });

      it("is expected to include('basketball')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport,level",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.lazyPropsPath(), { headers: headers });
        expect(t.response.body).toContain("basketball");
      });

      it("is expected to include('worse')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport,level",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.lazyPropsPath(), { headers: headers });
        expect(t.response.body).toContain("worse");
      });

      it("is expected not to include('intense')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "sport,level",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.lazyPropsPath(), { headers: headers });
        expect(t.response.body).not.toContain("intense");
      });
    });
  });

  describe("optional prop rendering", () => {
    describe("on first load", () => {
      it("is expected to include inertia_div(page)", async () => {
        await t.get(t.optionalPropsPath());
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { regular: 1 },
          },
        );
        expect(t.response.body).toContain(inertiaDiv(page));
      });
    });

    describe("with a partial reload", () => {
      it("is expected to eq page.to_json", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "optional",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.optionalPropsPath(), { headers: headers });
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { regular: 1, optional: 1 },
          },
        );
        expect(t.response.body).toEqual(ActiveSupportJSON.encode(page));
      });
    });
  });

  describe("always prop rendering", () => {
    it("returns non-optional props on first load", async () => {
      const headers = { "X-Inertia": true };
      await t.get(t.alwaysPropsPath(), { headers: headers });
      expect(parsedBody(t).props).toEqual({ always: "always prop", regular: "regular prop" });
    });

    describe("with a partial reload", () => {
      it("returns listed and always props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "optional",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.alwaysPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({ always: "always prop", optional: "optional prop" });
      });
    });
  });

  describe("merged prop rendering", () => {
    it("returns non-optional props and meta on first load", async () => {
      const headers = { "X-Inertia": true };
      await t.get(t.mergePropsPath(), { headers: headers });
      expect(parsedBody(t).props).toEqual({
        merge: "merge prop",
        match_on: [{ id: 1 }],
        deep_merge: { deep: "merge prop" },
        deep_match_on: { deep: [{ id: 1 }] },
        regular: "regular prop",
      });
      expect(parsedBody(t).mergeProps).toContainExactly(
        "merge",
        "match_on",
        "deferred_merge",
        "deferred_match_on",
      );
      expect(parsedBody(t).deepMergeProps).toContainExactly(
        "deep_merge",
        "deep_match_on",
        "deferred_deep_merge",
        "deferred_deep_match_on",
      );
      expect(parsedBody(t).deferredProps).toEqual({
        default: [
          "deferred_merge",
          "deferred_match_on",
          "deferred_deep_merge",
          "deferred_deep_match_on",
          "deferred",
        ],
      });
      expect(parsedBody(t).matchPropsOn).toContainExactly(
        "deep_match_on.deep.id",
        "deferred_deep_match_on.deep.id",
        "deferred_match_on.id",
        "match_on.id",
      );
    });

    describe("with a partial reload", () => {
      it("returns listed merge props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data":
            "deferred_merge,deferred_deep_merge,deferred_deep_match_on,deferred_match_on",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.mergePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          deferred_merge: "deferred and merge prop",
          deferred_deep_merge: { deep: "deferred and merge prop" },
          deferred_deep_match_on: { deep: [{ id: 1 }] },
          deferred_match_on: [{ id: 1 }],
        });
        expect(parsedBody(t).mergeProps).toContainExactly("deferred_merge", "deferred_match_on");
        expect(parsedBody(t).deepMergeProps).toContainExactly(
          "deferred_deep_merge",
          "deferred_deep_match_on",
        );
        expect(parsedBody(t).deferredProps).toBeNil();
        expect(parsedBody(t).matchPropsOn).toContainExactly(
          "deferred_deep_match_on.deep.id",
          "deferred_match_on.id",
        );
      });
    });

    describe("with a reset header", () => {
      it("returns listed props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "deferred_merge,deferred_deep_merge",
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Reset": "deferred_merge,deferred_deep_merge",
        };
        await t.get(t.mergePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          deferred_merge: "deferred and merge prop",
          deferred_deep_merge: { deep: "deferred and merge prop" },
        });
        expect(parsedBody(t).mergeProps).toBeNil();
        expect(parsedBody(t).deferredProps).toBeNil();
        expect(parsedBody(t).matchPropsOn).toBeNil();
      });
    });

    describe("with an except header", () => {
      it("returns only the excepted props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "deferred_merge,deferred_deep_merge,deep_match_on",
          "X-Inertia-Partial-Except": "deferred_merge",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.mergePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          deferred_deep_merge: { deep: "deferred and merge prop" },
          deep_match_on: { deep: [{ id: 1 }] },
        });
        expect(parsedBody(t).mergeProps).toBeNil();
        expect(parsedBody(t).deepMergeProps).toContainExactly(
          "deferred_deep_merge",
          "deep_match_on",
        );
        expect(parsedBody(t).deferredProps).toBeNil();
        expect(parsedBody(t).matchPropsOn).toContainExactly("deep_match_on.deep.id");
      });
    });
  });

  describe("scroll props rendering", () => {
    it("includes scroll props metadata in response without reset", async () => {
      const headers = { "X-Inertia": true };
      await t.get("/scroll_test", { headers: headers });
      expect(t.response.isSuccessful).toBeTruthy();
      expect(parsedBody(t).scrollProps).toInclude("users");
      expect(parsedBody(t).scrollProps.users).toInclude({
        pageName: "page",
        currentPage: 1,
        nextPage: 2,
        previousPage: null,
        reset: false,
      });
    });

    describe("with reset header", () => {
      it("marks scroll props as reset", async () => {
        const headers = { "X-Inertia": true, "X-Inertia-Reset": "users" };
        await t.get("/scroll_test", { headers: headers });
        expect(t.response.isSuccessful).toBeTruthy();
        expect(parsedBody(t).scrollProps.users.reset).toBe(true);
      });
    });
  });

  describe("scroll props merge intent", () => {
    it("prepends the scroll prop when loading the previous page", async () => {
      await t.get("/scroll_test", {
        headers: {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "users",
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Infinite-Scroll-Merge-Intent": "prepend",
        },
      });
      expect(parsedBody(t).prependProps).toEqual(["users"]);
      expect(parsedBody(t).mergeProps).toBeNil();
    });
  });

  describe("shared scroll props rendering", () => {
    it("includes scroll props metadata in response without reset", async () => {
      const headers = { "X-Inertia": true };
      await t.get("/shared_scroll_test", { headers: headers });
      expect(t.response.isSuccessful).toBeTruthy();
      expect(parsedBody(t).scrollProps).toInclude("users");
      expect(parsedBody(t).scrollProps.users).toInclude({
        pageName: "page",
        currentPage: 1,
        nextPage: 2,
        previousPage: null,
        reset: false,
      });
    });
  });

  describe("deferred scroll props rendering", () => {
    describe("on initial load", () => {
      it("excludes deferred scroll prop from props", async () => {
        const headers = { "X-Inertia": true };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(t.response.isSuccessful).toBeTruthy();
        expect(parsedBody(t).props).toEqual({ name: "Brian" });
      });

      it("includes deferred scroll prop in deferredProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(parsedBody(t).deferredProps).toEqual({ default: ["users"] });
      });

      it("excludes deferred scroll prop from scrollProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(parsedBody(t).scrollProps).toBeNil();
      });
    });

    describe("on partial request", () => {
      it("resolves deferred scroll prop in props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "users",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(t.response.isSuccessful).toBeTruthy();
        expect(parsedBody(t).props.users).toEqual([
          { id: 1, name: "User 1" },
          { id: 2, name: "User 2" },
        ]);
      });

      it("includes scroll metadata in scrollProps", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "users",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(parsedBody(t).scrollProps).toInclude("users");
        expect(parsedBody(t).scrollProps.users).toInclude({
          pageName: "page",
          currentPage: 1,
          nextPage: 2,
          previousPage: null,
        });
      });

      it("includes merge props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "users",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(parsedBody(t).mergeProps).toContain("users");
      });

      it("does not include deferredProps on partial request", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "users",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get("/deferred_scroll_test", { headers: headers });
        expect(parsedBody(t).deferredProps).toBeNil();
      });
    });

    describe("with custom group", () => {
      it("uses the custom group in deferredProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get("/deferred_scroll_test_custom_group", { headers: headers });
        expect(parsedBody(t).deferredProps).toEqual({ custom: ["users"] });
      });
    });
  });

  describe("prepend merge props rendering", () => {
    it("includes prepend props in response", async () => {
      const headers = { "X-Inertia": true };
      await t.get("/prepend_merge_test", { headers: headers });
      expect(t.response.isSuccessful).toBeTruthy();
      expect(parsedBody(t).prependProps).toContain("prepend_prop");
      expect(parsedBody(t).mergeProps).toContain("append_prop");
    });
  });

  describe("nested paths merge props rendering", () => {
    it("includes nested paths in merge props", async () => {
      const headers = { "X-Inertia": true };
      await t.get("/nested_paths_test", { headers: headers });
      expect(t.response.isSuccessful).toBeTruthy();
      expect(parsedBody(t).mergeProps).toContain("foo.data");
      expect(parsedBody(t).prependProps).toContain("bar.data.items");
    });

    it("includes match strategies for nested paths", async () => {
      const headers = { "X-Inertia": true };
      await t.get("/nested_paths_test", { headers: headers });
      expect(t.response.isSuccessful).toBeTruthy();
      expect(parsedBody(t).matchPropsOn).toContain("foo.data.id");
      expect(parsedBody(t).matchPropsOn).toContain("bar.data.items.uuid");
    });
  });

  describe("enhanced reset header handling", () => {
    it("excludes reset merge props from mergeProps array", async () => {
      const headers = {
        "X-Inertia": true,
        "X-Inertia-Partial-Data": "merge_prop",
        "X-Inertia-Partial-Component": "TestComponent",
        "X-Inertia-Reset": "merge_prop",
      };
      await t.get("/reset_test", { headers: headers });
      expect(t.response.isSuccessful).toBeTruthy();
      expect(parsedBody(t).props).toInclude("merge_prop");
      expect(parsedBody(t).mergeProps).toBeNil();
    });
  });

  describe("deferred prop rendering", () => {
    describe("on first load", () => {
      it("does not include defer props inside props in first load", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.deferredPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({ name: "Brian" });
      });

      it("returns deferredProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.deferredPropsPath(), { headers: headers });
        expect(parsedBody(t).deferredProps).toEqual({
          default: ["level", "grit"],
          other: ["sport"],
        });
      });
    });

    describe("with a partial reload", () => {
      it("is expected to eq page.to_json", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "level,grit",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.deferredPropsPath(), { headers: headers });
        const controller = applicationController(t);
        const page = await rendererPage(
          "TestComponent",
          controller,
          t.request,
          t.response,
          () => "",
          {
            props: { sport: "basketball", level: "worse than he believes", grit: "intense" },
          },
        );
        expect(t.response.body).toEqual(ActiveSupportJSON.encode(page));
      });

      it("is expected to include('intense')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "level,grit",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.deferredPropsPath(), { headers: headers });
        expect(t.response.body).toContain("intense");
      });

      it("is expected to include('worse')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "level,grit",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.deferredPropsPath(), { headers: headers });
        expect(t.response.body).toContain("worse");
      });

      it("is expected not to include('basketball')", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "level,grit",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.deferredPropsPath(), { headers: headers });
        expect(t.response.body).not.toContain("basketball");
      });

      it("does not deferredProps key in json", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "level,grit",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.deferredPropsPath(), { headers: headers });
        expect(parsedBody(t).deferredProps ?? null).toBe(null);
      });
    });

    describe("with shared data", () => {
      it("does not include defer props inside props in first load", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.sharedDeferredPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({ name: "Brian" });
      });

      it("returns deferredProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.sharedDeferredPropsPath(), { headers: headers });
        expect(parsedBody(t).deferredProps).toEqual({ default: ["grit"] });
      });
    });

    describe("with a rescued deferred prop", () => {
      it("omits the rescued prop from props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "permissions",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.rescuedDeferredPropsPath(), { headers: headers });
        expect(parsedBody(t).props).not.toHaveKey("permissions");
      });

      it("returns the rescued key in rescuedProps", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "permissions",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.rescuedDeferredPropsPath(), { headers: headers });
        expect(parsedBody(t).rescuedProps).toEqual(["permissions"]);
      });
    });
  });

  describe("cached prop rendering", () => {
    describe("InertiaRails.cache in props", () => {
      it("includes cached prop value in response", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
        const headers = { "X-Inertia": true };
        await t.get(t.cachedPropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({ name: "Brian", stats: { count: 42 } });
      });

      it("writes to cache store", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
        const headers = { "X-Inertia": true };
        await t.get(t.cachedPropsPath(), { headers: headers });
        expect(await cacheStore.read("inertia_rails/@2/stats_key")).toEqual(
          ActiveSupportJSON.encode({ count: 42 }),
        );
      });

      it("returns RawJson on second request", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
        const headers = { "X-Inertia": true };
        await t.get(t.cachedPropsPath(), { headers: headers });
        await t.get(t.cachedPropsPath(), { headers: headers });
        expect(parsedBody(t).props.stats).toEqual({ count: 42 });
      });

      it("embeds the cached JSON without parsing it again on a cache hit", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
        const headers = { "X-Inertia": true };
        await t.get(t.cachedPropsPath(), { headers: headers });
        vi.spyOn(JSON, "parse");
        await t.get(t.cachedPropsPath(), { headers: headers });
        expect(parsedBody(t).props.stats).toEqual({ count: 42 });
        expect(JSON.parse).not.toHaveBeenCalledWith(ActiveSupportJSON.encode({ count: 42 }));
      });
    });

    describe("cached deferred prop", () => {
      describe("on first load", () => {
        it("excludes deferred prop from props", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = { "X-Inertia": true };
          await t.get(t.cachedDeferredPropsPath(), { headers: headers });
          expect(parsedBody(t).props).toEqual({ name: "Brian" });
        });

        it("includes deferredProps metadata", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = { "X-Inertia": true };
          await t.get(t.cachedDeferredPropsPath(), { headers: headers });
          expect(parsedBody(t).deferredProps).toEqual({ feed: ["feed"] });
        });

        it("does not write to cache on first load", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = { "X-Inertia": true };
          await t.get(t.cachedDeferredPropsPath(), { headers: headers });
          expect(await cacheStore.read("inertia_rails/@2/feed_key")).toBeNull();
        });
      });

      describe("on partial reload (cache miss)", () => {
        it("evaluates block and returns fresh data", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "feed",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.cachedDeferredPropsPath(), { headers: headers });
          expect(parsedBody(t).props.feed).toEqual(["fresh_item"]);
        });

        it("writes result to cache", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "feed",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.cachedDeferredPropsPath(), { headers: headers });
          expect(await cacheStore.read("inertia_rails/@2/feed_key")).toEqual(
            ActiveSupportJSON.encode(["fresh_item"]),
          );
        });
      });

      describe("on partial reload (cache hit)", () => {
        it("returns cached data without evaluating block", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          await cacheStore.write("inertia_rails/@2/feed_key", '["cached_item"]');
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "feed",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.cachedDeferredPropsPath(), { headers: headers });
          expect(parsedBody(t).props.feed).toEqual(["cached_item"]);
        });
      });
    });

    describe("cached optional prop", () => {
      describe("on first load", () => {
        it("excludes optional prop from props", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = { "X-Inertia": true };
          await t.get(t.optionalCachedPropsPath(), { headers: headers });
          expect(parsedBody(t).props).toEqual({ regular: "regular prop" });
        });

        it("does not write to cache on first load", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = { "X-Inertia": true };
          await t.get(t.optionalCachedPropsPath(), { headers: headers });
          expect(await cacheStore.read("inertia_rails/@2/categories_key")).toBeNull();
        });
      });

      describe("on partial reload (cache miss)", () => {
        it("evaluates block and returns data", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.optionalCachedPropsPath(), { headers: headers });
          expect(parsedBody(t).props.categories).toEqual(["category1", "category2"]);
        });

        it("writes result to cache", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.optionalCachedPropsPath(), { headers: headers });
          expect(await cacheStore.read("inertia_rails/@2/categories_key")).toEqual(
            ActiveSupportJSON.encode(["category1", "category2"]),
          );
        });
      });

      describe("on partial reload (cache hit)", () => {
        it("returns cached data without evaluating block", async () => {
          const cacheStore = new MemoryStore();
          vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(cacheStore);
          await cacheStore.write("inertia_rails/@2/categories_key", '["cached_cat"]');
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.optionalCachedPropsPath(), { headers: headers });
          expect(parsedBody(t).props.categories).toEqual(["cached_cat"]);
        });
      });
    });
  });

  describe("view configuration options", () => {
    afterEach(() => {
      InertiaRails.configure((config) => {
        config.useScriptElementForInitialPage = false;
        return (config.rootDomId = "app");
      });
    });
    describe("root_dom_id", () => {
      describe("with default root_dom_id", () => {
        it('renders div with id="app"', async () => {
          await t.get(t.componentPath());
          expect(t.response.body).toContain('<div id="app" data-page=');
        });
      });

      describe("with custom root_dom_id", () => {
        it("renders div with custom id", async () => {
          InertiaRails.configure((c) => (c.rootDomId = "custom-root"));
          await t.get(t.componentPath());
          expect(t.response.body).toContain('<div id="custom-root" data-page=');
        });
      });
    });

    describe("use_script_element_for_initial_page", () => {
      describe("when false (default)", () => {
        it("renders div with data-page attribute", async () => {
          await t.get(t.componentPath());
          expect(t.response.body).toContain('<div id="app" data-page=');
        });

        it("does not render script element for page data", async () => {
          await t.get(t.componentPath());
          expect(t.response.body).not.toContain("<script data-page=");
        });
      });

      describe("when true", () => {
        it("renders script element with page data", async () => {
          InertiaRails.configure((c) => (c.useScriptElementForInitialPage = true));
          await t.get(t.componentPath());
          expect(t.response.body).toContain('<script data-page="app" type="application/json">');
          const controller = applicationController(t);
          const page = await rendererPage(
            "TestComponent",
            controller,
            t.request,
            t.response,
            () => "",
          );
          expect(t.response.body).toContain(ActiveSupportJSON.encode(page));
          expect(t.response.body).toContain("</script>");
        });

        it("renders div without data-page attribute", async () => {
          InertiaRails.configure((c) => (c.useScriptElementForInitialPage = true));
          await t.get(t.componentPath());
          expect(t.response.body).toContain('<div id="app"></div>');
        });
      });

      describe("when true with custom root_dom_id", () => {
        it("renders script element with custom data-page attribute", async () => {
          InertiaRails.configure((c) => {
            c.useScriptElementForInitialPage = true;
            return (c.rootDomId = "inertia-app");
          });
          await t.get(t.componentPath());
          expect(t.response.body).toContain(
            '<script data-page="inertia-app" type="application/json">',
          );
        });

        it("renders div with custom id", async () => {
          InertiaRails.configure((c) => {
            c.useScriptElementForInitialPage = true;
            return (c.rootDomId = "inertia-app");
          });
          await t.get(t.componentPath());
          expect(t.response.body).toContain('<div id="inertia-app"></div>');
        });
      });
    });
  });

  describe("once prop rendering", () => {
    describe("on first load", () => {
      it("returns props on first load", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({
          cached_data: "expensive data",
          regular: "regular prop",
        });
      });

      it("returns onceProps metadata", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_data: { prop: "cached_data" } });
      });
    });

    describe("with expires_in", () => {
      it("includes expiresAt in onceProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsWithExpiresInPath(), { headers: headers });
        const onceProps = parsedBody(t).onceProps;
        expect(onceProps.cached_data.expiresAt).toBeTypeOf("number");
        expect(onceProps.cached_data.expiresAt).toBeGreaterThan(
          Math.trunc(Time.current().toF() * 1000),
        );
      });
    });

    describe("with custom key", () => {
      it("uses custom key in onceProps", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsWithCustomKeyPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toHaveKey("my_custom_key");
        expect(parsedBody(t).onceProps.my_custom_key.prop).toBe("cached_data");
      });
    });

    describe("with X-Inertia-Except-Once-Props header", () => {
      it("excludes cached once props from props", async () => {
        const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "cached_data" };
        await t.get(t.oncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).not.toHaveKey("cached_data");
        expect(parsedBody(t).props).toInclude({ regular: "regular prop" });
      });

      it("still includes once props in onceProps metadata", async () => {
        const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "cached_data" };
        await t.get(t.oncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_data: { prop: "cached_data" } });
      });
    });

    describe("with custom key and X-Inertia-Except-Once-Props header", () => {
      it("excludes prop by custom key", async () => {
        const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "my_custom_key" };
        await t.get(t.oncePropsWithCustomKeyPath(), { headers: headers });
        expect(parsedBody(t).props).not.toHaveKey("cached_data");
      });
    });

    describe("when refreshing once prop via partial reload", () => {
      it("returns the once prop when explicitly requested", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "cached_data",
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Except-Once-Props": "cached_data",
        };
        await t.get(t.oncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({ cached_data: "expensive data" });
      });

      it("includes prop in onceProps metadata", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "cached_data",
          "X-Inertia-Partial-Component": "TestComponent",
          "X-Inertia-Except-Once-Props": "cached_data",
        };
        await t.get(t.oncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_data: { prop: "cached_data" } });
      });
    });

    describe("with deferred once props", () => {
      it("returns deferredProps on first load", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.deferredOncePropsPath(), { headers: headers });
        expect(parsedBody(t).deferredProps).toEqual({ default: ["deferred_cached"] });
      });

      it("returns onceProps metadata", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.deferredOncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ deferred_cached: { prop: "deferred_cached" } });
      });

      describe("with a partial reload", () => {
        it("returns the deferred prop value", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "deferred_cached",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.deferredOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).toInclude({ deferred_cached: "deferred and cached" });
        });
      });

      describe("with a partial reload and prop already cached", () => {
        it("returns the prop when explicitly requested (bypasses cache)", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "deferred_cached",
            "X-Inertia-Partial-Component": "TestComponent",
            "X-Inertia-Except-Once-Props": "deferred_cached",
          };
          await t.get(t.deferredOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).toInclude({ deferred_cached: "deferred and cached" });
        });
      });
    });

    describe("with shared once props", () => {
      it("returns shared once props", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.sharedOncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({ shared_cached: "shared once data" });
      });

      it("returns onceProps metadata for shared props", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.sharedOncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ shared_cached: { prop: "shared_cached" } });
      });
    });

    describe("with partial reload requesting only specific props", () => {
      it("only includes requested props in props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "cached_one",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.multipleOncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({ cached_one: "first cached" });
      });

      it("only includes requested once props in onceProps", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Data": "cached_one",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.multipleOncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_one: { prop: "cached_one" } });
      });
    });

    describe("with partial reload excluding specific props", () => {
      it("excludes specified props from props", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Except": "cached_two",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.multipleOncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toEqual({
          cached_one: "first cached",
          regular: "regular prop",
        });
      });

      it("excludes specified once props from onceProps", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Except": "cached_two",
          "X-Inertia-Partial-Component": "TestComponent",
        };
        await t.get(t.multipleOncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_one: { prop: "cached_one" } });
      });
    });

    describe("with fresh: false (default behavior)", () => {
      it("returns the prop value on first load", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsNotFreshPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({ cached_data: "cached data" });
      });

      it("includes prop in onceProps metadata", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsNotFreshPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_data: { prop: "cached_data" } });
      });

      describe("when client has prop cached", () => {
        it("excludes the prop from response", async () => {
          const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "cached_data" };
          await t.get(t.oncePropsNotFreshPath(), { headers: headers });
          expect(parsedBody(t).props).not.toHaveKey("cached_data");
        });
      });
    });

    describe("with fresh: true (force refresh)", () => {
      it("returns the prop value", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsFreshPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({ cached_data: "fresh data" });
      });

      it("includes prop in onceProps metadata", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.oncePropsFreshPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ cached_data: { prop: "cached_data" } });
      });

      describe("when client has prop cached", () => {
        it("still includes the prop (bypasses cache)", async () => {
          const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "cached_data" };
          await t.get(t.oncePropsFreshPath(), { headers: headers });
          expect(parsedBody(t).props).toInclude({ cached_data: "fresh data" });
        });

        it("includes prop in onceProps so client updates cache", async () => {
          const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "cached_data" };
          await t.get(t.oncePropsFreshPath(), { headers: headers });
          expect(parsedBody(t).onceProps).toEqual({ cached_data: { prop: "cached_data" } });
        });
      });
    });

    describe("with mixed fresh and non-fresh once props", () => {
      it("includes fresh prop but excludes non-fresh prop from props", async () => {
        const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "foo,baz" };
        await t.get(t.oncePropsFreshAndNonFreshPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({ foo: "bar" });
        expect(parsedBody(t).props).not.toHaveKey("baz");
      });

      it("includes both props in onceProps metadata", async () => {
        const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "foo,baz" };
        await t.get(t.oncePropsFreshAndNonFreshPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ foo: { prop: "foo" }, baz: { prop: "baz" } });
      });
    });

    describe("with merge once props", () => {
      it("returns the prop value on first load", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.mergeOncePropsPath(), { headers: headers });
        expect(parsedBody(t).props).toInclude({ activity: [{ id: 1, action: "login" }] });
      });

      it("includes prop in mergeProps metadata", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.mergeOncePropsPath(), { headers: headers });
        expect(parsedBody(t).mergeProps).toEqual(["activity"]);
      });

      it("includes prop in onceProps metadata", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.mergeOncePropsPath(), { headers: headers });
        expect(parsedBody(t).onceProps).toEqual({ activity: { prop: "activity" } });
      });

      describe("when client has prop cached", () => {
        it("excludes prop from props", async () => {
          const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "activity" };
          await t.get(t.mergeOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).not.toHaveKey("activity");
        });

        it("still includes prop in mergeProps metadata", async () => {
          const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "activity" };
          await t.get(t.mergeOncePropsPath(), { headers: headers });
          expect(parsedBody(t).mergeProps).toEqual(["activity"]);
        });

        it("still includes prop in onceProps metadata", async () => {
          const headers = { "X-Inertia": true, "X-Inertia-Except-Once-Props": "activity" };
          await t.get(t.mergeOncePropsPath(), { headers: headers });
          expect(parsedBody(t).onceProps).toEqual({ activity: { prop: "activity" } });
        });
      });

      describe("when refreshing via partial reload", () => {
        it("returns the prop when explicitly requested", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "activity",
            "X-Inertia-Partial-Component": "TestComponent",
            "X-Inertia-Except-Once-Props": "activity",
          };
          await t.get(t.mergeOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).toInclude({ activity: [{ id: 1, action: "login" }] });
        });
      });
    });

    describe("with optional once props", () => {
      describe("on first load", () => {
        it("excludes optional prop from props on first load", async () => {
          const headers = { "X-Inertia": true };
          await t.get(t.optionalOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).not.toHaveKey("categories");
          expect(parsedBody(t).props).toInclude({ regular: "regular prop" });
        });

        it("includes onceProps metadata so client knows to cache when requested", async () => {
          const headers = { "X-Inertia": true };
          await t.get(t.optionalOncePropsPath(), { headers: headers });
          expect(parsedBody(t).onceProps).toEqual({ categories: { prop: "categories" } });
        });
      });

      describe("with a partial reload requesting the optional prop", () => {
        it("returns the optional prop when explicitly requested", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.optionalOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).toInclude({ categories: ["category1", "category2"] });
        });

        it("includes prop in onceProps metadata", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
          };
          await t.get(t.optionalOncePropsPath(), { headers: headers });
          expect(parsedBody(t).onceProps).toEqual({ categories: { prop: "categories" } });
        });
      });

      describe("when refreshing optional once prop (explicit request bypasses cache)", () => {
        it("returns prop when explicitly requested even with cache header", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
            "X-Inertia-Except-Once-Props": "categories",
          };
          await t.get(t.optionalOncePropsPath(), { headers: headers });
          expect(parsedBody(t).props).toInclude({ categories: ["category1", "category2"] });
        });

        it("includes prop in onceProps metadata", async () => {
          const headers = {
            "X-Inertia": true,
            "X-Inertia-Partial-Data": "categories",
            "X-Inertia-Partial-Component": "TestComponent",
            "X-Inertia-Except-Once-Props": "categories",
          };
          await t.get(t.optionalOncePropsPath(), { headers: headers });
          expect(parsedBody(t).onceProps).toEqual({ categories: { prop: "categories" } });
        });
      });
    });
  });

  describe("with dot-notated prop keys", () => {
    it("expands them into nested props", async () => {
      await t.get(t.dottedPropsPath(), { headers: { "X-Inertia": true } });
      expect(parsedBody(t).props).toEqual({ auth: { user: "Brandon", role: "admin" } });
    });

    it("expands them the same when they come before a closure they extend", async () => {
      await t.get(t.dottedPropsPath(), { headers: { "X-Inertia": true } });
      const expected = t.response.body;
      await t.get(t.dottedFirstPropsPath(), { headers: { "X-Inertia": true } });
      expect(parsedBody(t).props).toEqual({ auth: { user: "Brandon", role: "admin" } });
      expect(t.response.body).toEqual(expected.replace("/dotted_props", "/dotted_first_props"));
    });
  });
});

function applicationController(t: Session): Controller {
  const controller = new ApplicationController();
  controller.setRequestBang(t.request);
  return controller;
}

async function rendererPage(...args: Parameters<typeof Renderer.new>): Promise<Page> {
  return ((await Renderer.new(...args)) as unknown as { page(): Promise<Page> }).page();
}

function inertiaDiv(page: Page) {
  return `<div id="app" data-page="${CGI.escapeHTML(ActiveSupportJSON.encode(page))}"></div>`;
}
