import type { Source } from "../../lib/devtools/source-locator.js";
import type { RackResponse } from "@blazetrails/rack";
import type { Json } from "../test-helper.js";
import { utimesSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Config } from "../../lib/devtools/config.js";
import { UploadedFile } from "@blazetrails/rack-test";
import { stubSsrSuccess } from "../support/ssr.js";
import { MockRequest, type RackApp } from "@blazetrails/rack";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Devtools, InertiaRails } from "../../lib/index.js";
import { integrationSession, parsedBody } from "../test-helper.js";
import { ApplicationController } from "../dummy/app/controllers/application-controller.js";
import {
  withInertiaConfig,
  withDevtoolsConfig,
  withForgeryProtection,
  captureLog,
} from "../support/helper-module.js";
import { ActionController, Mapper } from "@blazetrails/actionpack";
import {
  EnvironmentInquirer,
  ActiveSupportJSON,
  MemoryStore,
  isBlank,
} from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Trails } from "@blazetrails/trailties";

describe("InertiaRails DevTools", () => {
  const devtools = () => InertiaRails.configuration().devtools;

  async function entries(): Promise<Json[]> {
    return Devtools.store().list() as unknown as Json[];
  }

  async function entry(): Promise<Json> {
    return Devtools.store().read(String((await entries())[0].id)) as unknown as Json;
  }

  function inDevelopment() {
    devtools().authorize = null;
    return vi.spyOn(Trails, "env", "get").mockReturnValue(new EnvironmentInquirer("development"));
  }

  describe("when disabled", () => {
    withDevtoolsConfig({ enabled: false });
    it("records nothing and stamps no headers", async () => {
      const t = integrationSession();

      await t.get(t.devtoolsPropsPath());
      expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
      expect(t.response.body).not.toContain("data-inertia-devtools-id");
    });

    it("does not claim the read API paths", async () => {
      const t = integrationSession();

      await expect(async () => {
        await t.get("/_inertia/devtools/entries");
      }).rejects.toThrow(ActionController.RoutingError);
    });
  });

  describe("when enabled", () => {
    withDevtoolsConfig({ enabled: true, authorize: () => true });
    let dir: string;
    beforeEach(() => {
      dir = Dir.mktmpdir("inertia-devtools");
      devtools().storagePath = dir;
    });
    afterEach(() => {
      FileUtils.rmRf(dir);
      devtools().storagePath = Config.DEFAULTS.storagePath;
    });

    describe("discovery", () => {
      it("injects the id into the initial page load", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath());
        const id = t.response.headers.get("x-inertia-devtools-id");
        expect(t.response.body).toContain(
          `<script data-inertia-devtools-id="" type="application/json">"${id}"</script>`,
        );
      });

      it("reports the prefix the app is mounted under", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), { env: { SCRIPT_NAME: "/sub" } });
        expect(t.response.headers.get("x-inertia-devtools-base-path")).toBe("/sub");
        expect(t.response.body).toContain(
          '<script data-inertia-devtools-id="" data-inertia-devtools-base-path="/sub"',
        );
      });

      it("reports no base path at the root", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath());
        expect(t.response.headers).not.toInclude("x-inertia-devtools-base-path");
        expect(t.response.body).not.toContain("data-inertia-devtools-base-path");
      });

      it("leaves out what the browser fetches for images, scripts, and sockets", async () => {
        const t = integrationSession();

        for (const destination of ["image", "script", "websocket"]) {
          await t.get(t.devtoolsPropsPath(), { headers: { "Sec-Fetch-Dest": destination } });
          expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
        }
        await t.get(t.devtoolsPropsPath(), { headers: { "Sec-Fetch-Dest": "document" } });
        expect((await entries()).length).toBe(1);
      });

      it("redacts each redirect location a Rack app returns as an array", async () => {
        inDevelopment();
        const locations = ["/next#section", "/callback#access_token=fragment-secret&state=public"];
        for (const header of ["location", "x-inertia-location"]) {
          const app = async (_env: unknown): Promise<RackResponse> => [
            302,
            { [header]: locations },
            [],
          ];
          const [, headers] = (await new Devtools.Middleware(app).call(
            MockRequest.envFor("/old"),
          )) as never as [number, Record<string, string>];
          const entry = (await Devtools.store().read(
            headers["x-inertia-devtools-id"],
          )) as unknown as Json;
          expect(headers[header]).toEqual(locations);
          expect(entry.http.responseHeaders[header]).toBe("/next#section, /callback#[REDACTED]");
          expect(entry.__meta.redirectLocation).toBe("/next#section, /callback#[REDACTED]");
        }
      });

      describe("with server-side rendering", () => {
        withInertiaConfig({ ssrEnabled: true, ssrUrl: "http://localhost:13714" });
        it("renders the tag after the server-rendered page", async () => {
          const t = integrationSession();
          stubSsrSuccess({ head: [], body: '<div id="app">SSR</div>' });
          await t.get(t.devtoolsPropsPath());
          expect(t.response.body).toContain(
            '<div id="app">SSR</div><script data-inertia-devtools-id=""',
          );
        });
      });

      it("records the headers the browser receives, cookies redacted", async () => {
        const t = integrationSession();

        await t.post("/redirect_with_inertia_errors", { headers: { "X-Inertia": true } });
        expect((await entry()).http.responseHeaders).toInclude({ "set-cookie": "[REDACTED]" });
      });

      describe("with paths to skip", () => {
        withDevtoolsConfig({ except: ["devtools_plain", /^\/devtools_kinds/] });
        it("skips paths matched by a glob or a regexp", async () => {
          const t = integrationSession();

          await t.get(t.devtoolsPlainPath());
          expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
          await t.get(t.devtoolsKindsPath());
          expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
          expect(await entries()).toBeEmpty();
        });
      });
    });

    describe("batching", () => {
      it("starts a new batch on a full page visit, ignoring the incoming parent", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), { headers: { "X-Inertia-Devtools-Parent": "ignored" } });
        expect(t.response.headers.get("x-inertia-devtools-parent-out")).toEqual(
          t.response.headers.get("x-inertia-devtools-id"),
        );
        expect((await entries())[0].batchId).toBeNull();
      });

      it("continues the batch across Inertia requests", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), {
          headers: { "X-Inertia": true, "X-Inertia-Devtools-Parent": "batch-1" },
        });
        expect(t.response.headers.get("x-inertia-devtools-parent-out")).toBe("batch-1");
        expect((await entries())[0].batchId).toBe("batch-1");
      });

      it("gives a prefetch its own batch root while recording it under the originating batch", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Devtools-Parent": "batch-1",
            Purpose: "prefetch",
          },
        });
        expect(t.response.headers.get("x-inertia-devtools-parent-out")).toEqual(
          t.response.headers.get("x-inertia-devtools-id"),
        );
        expect((await entries())[0].batchId).toBe("batch-1");
      });
    });

    it("derives the request type from the request headers", async () => {
      const t = integrationSession();

      const inertia = { "X-Inertia": true };
      const partial = {
        ...inertia,
        "X-Inertia-Partial-Component": "DevtoolsComponent",
        "X-Inertia-Partial-Data": "name",
      };
      const requests = {
        initial: {},
        navigate: { ...inertia, Precognition: "" },
        precognition: { ...inertia, Precognition: "true" },
        deferred: { ...partial, "X-Inertia-Devtools-Deferred": "1" },
        poll: { ...partial, "X-Inertia-Devtools-Poll": "1" },
        partial: partial,
        prefetch: { ...inertia, Purpose: "Prefetch" },
      };
      const recorded: Record<string, string> = {};
      for (const [type, headers] of Object.entries(requests)) {
        await t.get(t.devtoolsPropsPath(), { headers });
        recorded[type] = String((await entries())[0].requestType);
      }
      await t.get(t.devtoolsPlainPath());
      expect(recorded).toEqual(
        Object.fromEntries(Object.keys(requests).map((type) => [type, type])),
      );
      expect((await entries())[0].requestType).toBe("http");
    });

    describe("the entry", () => {
      it("carries the protocol metadata", async () => {
        const t = integrationSession();

        const recorded = await (async () => {
          await t.get(t.devtoolsPropsPath(), {
            headers: { "X-Inertia-Devtools-Tab": "tab-1", "X-Inertia-Devtools-Visit": "v-1" },
          });
          return await entry();
        })();
        expect(recorded.__meta).toInclude({
          component: "DevtoolsComponent",
          method: "GET",
          status: 200,
          tabUuid: "tab-1",
          visitId: "v-1",
        });
        expect(recorded.__meta.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
        expect(recorded.__meta.serverTimingMs).toBeTypeOf("number");
      });

      it("badges every prop kind", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsKindsPath(), { headers: { "X-Inertia": true } });
        const badges = (await entry()).props;
        expect(badges.plain).toInclude({ inertiaType: null });
        expect(badges.always).toInclude({ inertiaType: "always" });
        expect(badges.items).toInclude({ inertiaType: "merge", mergeDirection: "append" });
        expect(badges.prepended).toInclude({ inertiaType: "merge", mergeDirection: "prepend" });
        expect(badges.matched).toInclude({ inertiaType: "merge", deepMerge: true });
        expect(badges.deep).toInclude({ inertiaType: "merge", deepMerge: true });
        expect(badges.settings).toInclude({ inertiaType: "once", once: true });
        expect(badges.users).toInclude({ inertiaType: "scroll", mergeDirection: "append" });
        expect(badges.ticker).toInclude({ inertiaType: null, live: true });
        expect(badges.always).not.toHaveKey("live");
      });

      it("keeps the group of a deferred scroll prop", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsKindsPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Partial-Component": "DevtoolsComponent",
            "X-Inertia-Partial-Data": "more_users",
            "X-Inertia-Devtools-Deferred": "1",
          },
        });
        expect((await entry()).props.more_users).toInclude({
          inertiaType: "scroll",
          deferGroup: "custom",
        });
      });

      it("badges a deferred prop on the request that delivers it", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Partial-Component": "DevtoolsComponent",
            "X-Inertia-Partial-Data": "deferred",
            "X-Inertia-Devtools-Deferred": "1",
          },
        });
        expect((await entry()).props.deferred).toInclude({
          inertiaType: "defer",
          deferGroup: "default",
        });
      });

      it("keeps a rescued deferred prop, which has no value in the page", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsRescuedPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Partial-Component": "DevtoolsComponent",
            "X-Inertia-Partial-Data": "failing",
            "X-Inertia-Devtools-Deferred": "1",
          },
        });
        expect((await entry()).props.failing).toInclude({
          inertiaType: "defer",
          rescued: true,
        });
        expect((await entry()).propValues).not.toContain("failing");
      });

      it("flags a prop the visit resets", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsKindsPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Partial-Component": "DevtoolsComponent",
            "X-Inertia-Partial-Data": "items",
            "X-Inertia-Reset": "items",
          },
        });
        expect((await entry()).props.items).toInclude({ inertiaType: "merge", reset: true });
      });

      it("drops the defer type on a manual partial reload", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), {
          headers: {
            "X-Inertia": true,
            "X-Inertia-Partial-Component": "DevtoolsComponent",
            "X-Inertia-Partial-Data": "deferred,optional",
          },
        });
        expect((await entry()).props.deferred.inertiaType).toBeNil();
        expect((await entry()).props.optional).toInclude({ inertiaType: "optional" });
      });

      it("links a nested prop of a shared hash to its share, not to the render", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsNestedSharePath());
        const badge = (await entry()).props["auth.badge"];
        expect(badge.shareSource.file).toEndWith("inertia-devtools-test-controller.ts");
        expect(badge).not.toHaveKey("renderSource");
      });

      it("treats a shared key the render replaced as a rendered prop", async () => {
        const t = integrationSession();

        await t.get(t.mergeSharedPath(), { headers: { "X-Inertia": true } });
        const nested = (await entry()).props.nested;
        expect(nested).toInclude({ shared: false });
        expect(nested).not.toHaveKey("shareSource");
        expect(nested.renderSource.file).toEndWith("inertia-merge-shared-controller.ts");
      });

      it("flags shared props and links them to their share call", async () => {
        const t = integrationSession();

        const recorded = await (async () => {
          await t.get(t.devtoolsPropsPath(), {
            headers: { "X-Inertia-Devtools-Tab": "tab-1", "X-Inertia-Devtools-Visit": "v-1" },
          });
          return await entry();
        })();
        expect(recorded.props.app_name).toInclude({ shared: true });
        expect(recorded.props.app_name.shareSource.file).toEndWith(
          "inertia-devtools-test-controller.ts",
        );
      });

      it("links a shared prop overridden in a subclass to the override", async () => {
        const t = integrationSession();

        await t.get(t.shareWithInheritedPath());
        const recorded = await entry();
        expect(recorded.propValues.name).toBe("No Longer Brandon");
        expect(recorded.props.name.shareSource.file).toEndWith(
          "inertia-child-share-test-controller.ts",
        );
      });

      it("links a prop shared from a block to the line of its key", async () => {
        const t = integrationSession();

        await t.get(t.sharePath());
        const source = (await entry()).props.position.shareSource as unknown as Source;
        expect(source.file).toEndWith("inertia-share-test-controller.ts");
        expect(File.readlines(source.file)[source.line - 1]).toContain("position:");
      });

      it("links a prop whose key cannot be found to the render call", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsCollectionPath());
        const recorded = await entry();
        expect(recorded.props["rows.1.tag"].renderSource).toEqual(recorded.renderSource);
      });

      it("links props to where the serializer that produced them declared them", async () => {
        const t = integrationSession();

        await t.get(t.serializerPropsPath(), { headers: { "X-Inertia": true } });
        const recorded = await entry();
        const serializer = String(
          Trails.root()!.join("app/controllers/inertia-serializer-test-controller.ts"),
        );
        expect(recorded.props.count.renderSource).toEqual({ file: serializer, line: 10 });
        expect(recorded.props["course.title"].renderSource).toEqual({ file: serializer, line: 5 });
      });

      it("links props of a serializer a closure returned", async () => {
        const t = integrationSession();

        await t.get(t.lazySerializerPropsPath(), { headers: { "X-Inertia": true } });
        const serializer = String(
          Trails.root()!.join("app/controllers/inertia-serializer-test-controller.ts"),
        );
        expect((await entry()).props["course.title"].renderSource).toEqual({
          file: serializer,
          line: 5,
        });
      });

      it("links to the render call when a serializer fails to say where its props are", async () => {
        const t = integrationSession();

        vi.spyOn(Devtools, "report").mockImplementation(() => {});
        await t.get(t.brokenSerializerPropsPath(), { headers: { "X-Inertia": true } });
        const recorded = await entry();
        expect(parsedBody(t).props).toInclude({ count: 1 });
        expect(recorded.props.count.renderSource).toEqual(recorded.renderSource);
        expect(Devtools.report).toHaveBeenCalledTimes(1);
      });

      it("links an implicit render to its action, not to a filter around it", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsImplicitPath(), { headers: { "X-Inertia": true } });
        const source = (await entry()).renderSource as unknown as Source;
        expect(source.file).toEndWith("inertia-devtools-implicit-controller.ts");
        const viteWrapperLines = 1;
        const definition = "show(";
        expect(File.readlines(source.file)[source.line - 1 - viteWrapperLines]).toContain(
          definition,
        );
      });

      it("links a rendered prop to the line it is declared on", async () => {
        const t = integrationSession();

        const recorded = await (async () => {
          await t.get(t.devtoolsPropsPath(), {
            headers: { "X-Inertia-Devtools-Tab": "tab-1", "X-Inertia-Devtools-Visit": "v-1" },
          });
          return await entry();
        })();
        const source = recorded.props.name.renderSource as unknown as Source;
        expect(source.file).toEndWith("inertia-devtools-test-controller.ts");
        expect(File.readlines(source.file)[source.line - 1]).toContain("name:");
      });

      it("resolves the route", async () => {
        const t = integrationSession();

        const recorded = await (async () => {
          await t.get(t.devtoolsPropsPath(), {
            headers: { "X-Inertia-Devtools-Tab": "tab-1", "X-Inertia-Devtools-Visit": "v-1" },
          });
          return await entry();
        })();
        expect(recorded.route.action).toBe("InertiaDevtoolsTestController#props");
        expect(recorded.route.actionSource.file).toEndWith("inertia-devtools-test-controller.ts");
      });

      it("records the matched URI pattern", async () => {
        const t = integrationSession();

        const recorded = await (async () => {
          await t.get(t.devtoolsPropsPath(), {
            headers: { "X-Inertia-Devtools-Tab": "tab-1", "X-Inertia-Devtools-Visit": "v-1" },
          });
          return await entry();
        })();
        expect(recorded.route.uri).toBe("/devtools_props");
      });

      describe("with the page file in a configured directory", () => {
        withDevtoolsConfig({ componentPaths: null });
        it("links the page file", async () => {
          const t = integrationSession();

          await Dir.mktmpdir(null, null, {}, async (root: string) => {
            const file = File.join(root, "DevtoolsComponent.vue");
            await File.write(file, "");
            devtools().componentPaths = [root];
            await t.get(t.devtoolsPropsPath(), {
              headers: { "X-Inertia-Devtools-Tab": "tab-1", "X-Inertia-Devtools-Visit": "v-1" },
            });
            expect((await entry()).componentPath).toEqual(file);
          });
        });
      });
    });

    it("names the matched route", async () => {
      const t = integrationSession();

      await t.get(t.devtoolsPropsPath());
      expect((await entry()).route.name).toBe("devtools_props");
    });

    describe("routes drawn with source locations", () => {
      beforeEach(() => {
        Mapper.routeSourceLocations = true;
        return Trails.application!.reloadRoutesBang();
      });
      afterEach(() => {
        Mapper.routeSourceLocations = false;
        return Trails.application!.reloadRoutesBang();
      });
      it("links route-defined renders to the route definition", async () => {
        const t = integrationSession();

        await t.get(t.inertiaRoutePath(), { headers: { "X-Inertia": true } });
        const source = (await entry()).renderSource as unknown as Source;
        expect(source.file.replace(/\?\d+$/, "")).toEndWith("config/routes.ts");
        const definition = "this.inertia({ inertia_route:";
        expect(File.readlines(source.file.replace(/\?\d+$/, ""))[source.line - 1]).toContain(
          definition,
        );
        expect((await entry()).route.actionSource).toEqual(source);
      });
    });

    describe("prop pruning", () => {
      it("keeps a row per top-level prop and per nested prop that carries metadata", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsNestedSharePath());
        const recorded = await entry();
        expect(Object.keys(recorded.props)).toInclude("auth", "auth.badge", "plain_nested");
        expect(Object.keys(recorded.props)).not.toInclude(
          "auth.user",
          "auth.user.profile.city",
          "plain_nested.a.b.c",
        );
        expect(recorded.props["auth.badge"]).toInclude({
          shared: false,
          inertiaType: "always",
        });
        expect(recorded.propValues).toInclude({
          auth: { badge: "A", user: { id: 1, profile: { city: "Portland" } } },
          "auth.badge": "A",
        });
        expect(Object.keys(recorded.propValues)).not.toContain("auth.user");
      });

      it("records a cached prop as its redacted data on a cache miss and on a cache hit", async () => {
        const t = integrationSession();

        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(new MemoryStore());
        {
          for (let i = 0; i < 2; i++) {
            await t.get(t.devtoolsCachedPath());
            expect((await entry()).propValues).toInclude({
              stats: { count: 42, password: "[REDACTED]" },
            });
          }
        }
      });

      it("keys array paths by the index of the element, even after an element rendered empty", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsCollectionPath());
        const recorded = await entry();
        expect(recorded.http.responseBody.value.props.rows[0]).toEqual({});
        expect(recorded.propValues).toInclude({ "rows.1.tag": "A", "rows.2.tag": "B" });
      });
    });

    describe("redaction", () => {
      it("omits a JSON response that is not valid UTF-8", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsInvalidJsonPath());
        expect((await entry()).http.responseBody).toEqual({
          status: "omitted",
          reason: "unserializable",
        });
      });

      it("redacts sensitive props, headers, and query parameters", async () => {
        const t = integrationSession();

        await t.get(`${t.devtoolsPropsPath()}?token=leaked`, {
          headers: { Authorization: "Bearer x", Cookie: "a=b" },
        });
        const recorded = await entry();
        expect(recorded.propValues.password).toBe("[REDACTED]");
        expect(recorded.http.requestHeaders.authorization).toBe("[REDACTED]");
        expect(recorded.http.requestHeaders.cookie).toBe("[REDACTED]");
        expect(recorded.__meta.url).toContain("token=%5BREDACTED%5D");
      });

      it("redacts keys inside a captured non-Inertia response body", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPlainPath());
        expect((await entry()).http.responseBody.value).toEqual({ ok: true, token: "[REDACTED]" });
      });

      it("omits a non-Inertia response body it cannot redact by key", async () => {
        const t = integrationSession();

        await t.get(t.nonInertiafiedPath());
        expect((await entry()).http.responseBody).toEqual({
          status: "omitted",
          reason: "non-inertia-response",
        });
      });

      it("applies the app filter_parameters to request parameters and URLs, not to props", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          params: ActiveSupportJSON.encode({ ssn: "123", name: "Ann" }),
          headers: { "X-Inertia": true, CONTENT_TYPE: "application/json" },
        });
        expect((await entry())?.http?.requestBody?.value).toInclude({
          ssn: "[REDACTED]",
          name: "Ann",
        });
        await t.get(`${t.devtoolsPropsPath()}?ssn=123`);
        const recorded = await entry();
        expect(recorded.__meta.url).toEndWith("?ssn=%5BREDACTED%5D");
        expect(recorded.propValues.ssn).toBe("123-45-6789");
      });

      it("records a URL with nothing to redact exactly as requested", async () => {
        const t = integrationSession();

        await t.get(`${t.devtoolsPropsPath()}?filter%5Bname%5D=a%20b&sort=-id#top`);
        expect((await entry()).__meta.url).toEndWith("?filter%5Bname%5D=a%20b&sort=-id");
        expect(Devtools.Redaction.redactUrl("/p?q=a+b&x[]=1#f")).toBe("/p?q=a+b&x[]=1#f");
      });

      it("redacts nested values recorded under flattened dot paths", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath());
        expect((await entry()).props["secrets.token"]).toInclude({ inertiaType: "always" });
        expect((await entry()).propValues["secrets.token"]).toBe("[REDACTED]");
      });

      it("redacts sensitive keys nested in query parameters", async () => {
        const t = integrationSession();

        await t.get(`${t.devtoolsPropsPath()}?user%5Btoken%5D=leaked`);
        expect((await entry()).__meta.url).toEndWith("?user%5Btoken%5D=%5BREDACTED%5D");
      });

      it("redacts the query of URLs carried in headers", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          headers: { "X-Inertia": true, Referer: "http://ex.com/r?token=leaked" },
        });
        const recorded = await entry();
        expect(recorded.http.requestHeaders.referer).toBe("http://ex.com/r?token=%5BREDACTED%5D");
        expect(recorded.http.responseHeaders.location).toContain("token=%5BREDACTED%5D");
      });

      it("redacts fragment secrets in recorded redirects without changing the live response", async () => {
        const t = integrationSession();

        for (const headers of [{}, { "X-Inertia": true }] as Record<string, unknown>[]) {
          await t.get(t.devtoolsFragmentRedirectPath(), { headers: headers });
          const header = Object.keys(headers).length === 0 ? "location" : "x-inertia-location";
          const id = t.response.headers.get("x-inertia-devtools-id");
          expect(t.response.status).toEqual(Object.keys(headers).length === 0 ? 302 : 409);
          expect(t.response.headers.get(header)).toBe(
            "http://external-website.com/callback#access_token=fragment-secret&state=public",
          );
          await t.get(`/_inertia/devtools/entries/${id}`);
          expect(t.response.status).toBe(200);
          const recorded = parsedBody(t);
          expect(recorded.http.responseHeaders[header]).toBe(
            "http://external-website.com/callback#[REDACTED]",
          );
          expect(recorded.__meta.redirectLocation).toBe(
            "http://external-website.com/callback#[REDACTED]",
          );
          expect(t.response.body).not.toContain("fragment-secret");
        }
      });

      it("redacts a raw body Rails did not parse", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          params: '{"password":"hunter2"}',
          headers: { "X-Inertia": true, CONTENT_TYPE: "text/plain" },
        });
        expect((await entry()).http.requestBody).toEqual({
          status: "present",
          value: { password: "[REDACTED]" },
        });
      });

      it("redacts form parameters and summarizes uploads", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          headers: { "X-Inertia": true },
          params: {
            password: "hunter2",
            file: new UploadedFile(import.meta.filename, "text/plain"),
          },
        });
        expect((await entry())?.http?.requestBody?.value).toEqual({
          password: "[REDACTED]",
          file: {
            name: File.basename(import.meta.filename),
            size: File.size(import.meta.filename),
            mimeType: "text/plain",
          },
        });
      });

      it("records the JSON body the client sent, not the params Rails wrapped", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          params: ActiveSupportJSON.encode({ name: "Ann" }),
          headers: { "X-Inertia": true, CONTENT_TYPE: "application/json" },
        });
        expect((await entry()).http.requestBody).toEqual({
          status: "present",
          value: { name: "Ann" },
        });
      });

      it("omits an unstructured body rather than storing it raw", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          params: "password=hunter2",
          headers: { "X-Inertia": true, CONTENT_TYPE: "text/plain" },
        });
        expect((await entry()).http.requestBody).toEqual({
          status: "omitted",
          reason: "unserializable",
        });
      });
    });

    describe("values JSON cannot hold", () => {
      it("records a header whose bytes are not valid UTF-8, with those bytes replaced", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPlainPath(), { headers: { "X-Weird": "caf\xE9" } });
        expect((await entry()).http.requestHeaders["x-weird"]).toBe("caf�");
      });

      it("drops the entry, not the response, when a body holds a number JSON cannot write", async () => {
        const t = integrationSession();

        vi.spyOn(Devtools, "report").mockImplementation(() => {});
        await t.post(t.devtoolsCreatePath(), {
          params: '{"amount":1e400}',
          headers: { "X-Inertia": true, CONTENT_TYPE: "application/json" },
        });
        expect(t.response.status).toBe(302);
        expect(await entries()).toBeEmpty();
        expect(Devtools.report).toHaveBeenCalledTimes(1);
      });
    });

    describe("redirects", () => {
      describe("with the location header redacted", () => {
        withDevtoolsConfig({ redactHeaders: ["location"] });
        it("redacts the redirect location the same way", async () => {
          const t = integrationSession();

          await t.post(t.devtoolsCreatePath(), { headers: { "X-Inertia": true } });
          expect((await entry()).__meta.redirectLocation).toBe("[REDACTED]");
        });
      });

      it("records a redirect whose location is not valid UTF-8", async () => {
        inDevelopment();
        const app = async (_env: unknown): Promise<RackResponse> => [
          302,
          { location: "/next\xFF" },
          [],
        ];
        const [, headers] = (await new Devtools.Middleware(app).call(
          MockRequest.envFor("/old"),
        )) as never as [number, Record<string, string>];
        const recorded = (await Devtools.store().read(
          headers["x-inertia-devtools-id"],
        )) as unknown as Json;
        expect(recorded.__meta.redirectLocation).toBe("/next�");
      });

      it("records the redirect target and an empty body", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), { headers: { "X-Inertia": true } });
        const recorded = await entry();
        expect(recorded.__meta).toInclude({ status: 302 });
        expect(recorded.__meta.redirectLocation).toContain("/devtools_props");
        expect(recorded.http.responseBody).toEqual({ status: "empty" });
      });

      it("omits a non-Inertia write body", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), { params: { password: "hunter2" } });
        expect((await entry()).http.requestBody).toEqual({
          status: "omitted",
          reason: "non-inertia-request",
        });
      });
    });

    describe("the gate", () => {
      it("looks up no share lines for requests it rejects", async () => {
        const t = integrationSession();

        devtools().authorize = () => false;
        vi.spyOn(Devtools.SourceLocator, "keySources");
        await t.get(t.sharePath());
        expect(Devtools.SourceLocator.keySources).not.toHaveBeenCalled();
      });

      it("records only what it approves, deciding in the controller that handled the request", async () => {
        const t = integrationSession();

        devtools().authorize = function () {
          return this.actionName === "props";
        };
        await t.get(t.devtoolsPlainPath());
        expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
        await t.get(t.devtoolsPropsPath());
        expect(t.response.body).toContain("data-inertia-devtools-id");
        expect((await entries()).map((meta) => meta.component)).toEqual(["DevtoolsComponent"]);
      });

      it("records nothing when it raises, and keeps the response", async () => {
        const t = integrationSession();

        vi.spyOn(Devtools, "report").mockImplementation(() => {});
        devtools().authorize = () => {
          throw new RuntimeError("gate");
        };
        await t.get(t.devtoolsPropsPath());
        expect(t.response.status).toBe(200);
        expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
        expect(await entries()).toBeEmpty();
        expect(Devtools.report).toHaveBeenCalledTimes(1);
      });

      it("records nothing outside development without one", async () => {
        const t = integrationSession();

        devtools().authorize = null;
        await t.get(t.devtoolsPropsPath());
        expect(t.response.headers).not.toInclude("x-inertia-devtools-id");
        expect(await entries()).toBeEmpty();
      });

      it("runs the read API behind the base controller", async () => {
        const t = integrationSession();

        devtools().authorize = function () {
          return this instanceof ApplicationController;
        };
        await t.get(t.devtoolsPropsPath());
        await t.get("/_inertia/devtools/entries");
        expect(parsedBody(t).length).toBe(1);
      });
    });

    describe("the read API", () => {
      it("forbids the request when no gate is configured", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        devtools().authorize = null;
        await t.get("/_inertia/devtools/entries");
        expect(t.response.status).toBe(403);
      });

      it("forbids the request when the gate denies it", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        devtools().authorize = function () {
          return this.session.get("admin");
        };
        await t.get("/_inertia/devtools/entries");
        expect(t.response.status).toBe(403);
      });

      it("is open in development without a gate", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        inDevelopment();
        await t.get("/_inertia/devtools/entries");
        expect(t.response.status).toBe(200);
      });

      it("lists entry metadata newest first", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(t.devtoolsPlainPath());
        await t.get("/_inertia/devtools/entries");
        const listed = parsedBody<Json[]>(t);
        expect(listed.length).toBe(2);
        expect(listed[0].requestType).toBe("http");
        expect(listed.map((item) => item.id)).toEqual(
          listed
            .map((item) => item.id)
            .sort()
            .reverse(),
        );
      });

      it("filters by component and type", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(t.devtoolsPlainPath());
        for (const [params, types] of [
          [{ component: "DevtoolsComponent" }, ["initial"]],
          [{ type: "http" }, ["http"]],
          [{ exclude: "http" }, ["initial"]],
        ] as const) {
          await t.get("/_inertia/devtools/entries", { params });
          expect(parsedBody<Json[]>(t).map((item) => item.requestType)).toEqual(types);
        }
      });

      it("reads offset and limit as decimal numbers", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(t.devtoolsPlainPath());
        await t.get("/_inertia/devtools/entries", { params: { offset: "0x1" } });
        expect(parsedBody(t).length).toBe(2);
      });

      it("clamps numeric limits to at least one", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(t.devtoolsPlainPath());
        await t.get("/_inertia/devtools/entries", { params: { limit: 1 } });
        expect(parsedBody(t).length).toBe(1);
        await t.get("/_inertia/devtools/entries", { params: { limit: 0 } });
        expect(parsedBody(t).length).toBe(1);
        await t.get("/_inertia/devtools/entries", { params: { limit: -1 } });
        expect(parsedBody(t).length).toBe(1);
      });

      it("keeps its own polling out of the log", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        const logged = await captureLog(async () => await t.get("/_inertia/devtools/entries"));
        expect(t.response.status).toBe(200);
        expect(logged).toBeEmpty();
        expect(await captureLog(async () => await t.get(t.devtoolsPropsPath()))).toContain(
          "Started GET",
        );
      });

      it("applies an offset", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(t.devtoolsPlainPath());
        await t.get("/_inertia/devtools/entries", { params: { offset: 1 } });
        expect(parsedBody(t).length).toBe(1);
        expect(parsedBody(t)[0].requestType).toBe("initial");
      });

      it("returns a single entry", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(`/_inertia/devtools/entries/${(await entries())[0].id}`);
        expect(parsedBody(t).__meta.component).toBe("DevtoolsComponent");
      });

      it("404s an unknown entry", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get(`/_inertia/devtools/entries/${Devtools.EntryStore.generateId()}`);
        expect(t.response.status).toBe(404);
      });

      it("does not record itself", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        await t.get("/_inertia/devtools/entries");
        expect((await entries()).length).toBe(1);
      });

      it("keeps its routes out of the app route listing", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        const routes = [...Trails.application!.routes().routes()].filter((route) =>
          String(route.path.spec).startsWith("/_inertia"),
        );
        expect(routes.map((route) => route.internal)).toEqual([true, true]);
      });

      it("serves an app without session middleware", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        inDevelopment();
        const env = MockRequest.envFor("/_inertia/devtools/entries");
        const [status] = await (Devtools.EntriesController!.action("index") as RackApp)(env);
        expect(status).toBe(200);
      });

      it("never writes the app session or cookies", async () => {
        const t = integrationSession();
        await t.get(t.devtoolsPropsPath());
        devtools().authorize = async function () {
          return (await this.session.get("inertia_errors")) || true;
        };
        await t.post("/redirect_with_inertia_errors");
        await withForgeryProtection(async () => await t.get("/_inertia/devtools/entries"));
        expect(isBlank(t.response.headers.get("Set-Cookie"))).toBeTruthy();
        await t.get("/empty_test", { headers: { "X-Inertia": true } });
        expect(parsedBody(t)?.props?.errors).toEqual({ uh: "oh" });
      });
    });

    describe("storage limits", () => {
      describe("with a limit of two", () => {
        withDevtoolsConfig({ limit: 2 });
        it("keeps only the newest entries for a tab", async () => {
          const t = integrationSession();

          const ids: unknown[] = [];
          for (let i = 0; i < 3; i++) {
            await t.get(t.devtoolsPropsPath(), { headers: { "X-Inertia-Devtools-Tab": "tab-1" } });
            ids.push(t.response.headers.get("x-inertia-devtools-id"));
          }
          expect((await entries()).map((meta) => meta.id)).toEqual(ids.slice(-2).reverse());
        });

        it("keeps only the newest entries that arrived without a tab", async () => {
          const t = integrationSession();

          const ids: unknown[] = [];
          for (let i = 0; i < 3; i++) {
            await t.get(t.devtoolsPropsPath());
            ids.push(t.response.headers.get("x-inertia-devtools-id"));
          }
          expect((await entries()).map((meta) => meta.id)).toEqual(ids.slice(-2).reverse());
        });
      });

      it("preserves large Inertia page and prop payloads", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsOversizedPath());
        const recorded = await entry();
        expect(recorded.http.responseBody.status).toBe("present");
        expect(recorded?.http?.responseBody?.value?.props?.blob.length).toBe(300_000);
        expect(recorded.propValues.blob.length).toBe(300_000);
        expect(recorded.props).toInclude("blob");
      });

      it("omits a request body over the size limit", async () => {
        const t = integrationSession();

        await t.post(t.devtoolsCreatePath(), {
          params: ActiveSupportJSON.encode({ blob: "x".repeat(300_000) }),
          headers: { "X-Inertia": true, CONTENT_TYPE: "application/json" },
        });
        expect((await entry()).http.requestBody).toEqual({
          status: "omitted",
          reason: "too-large",
        });
      });

      it("expires the entries of other tabs when a new tab starts", async () => {
        const t = integrationSession();

        await t.get(t.devtoolsPropsPath(), { headers: { "X-Inertia-Devtools-Tab": "old-tab" } });
        const stale = new Date(Date.now() - 25 * 3_600_000);
        const storagePath = devtools().storagePath;
        for (const file of Dir.glob(File.join(storagePath, "old-tab", "*.json")))
          utimesSync(file, stale, stale);
        await t.get(t.devtoolsPropsPath(), { headers: { "X-Inertia-Devtools-Tab": "new-tab" } });
        expect((await entries()).map((meta) => meta.tabUuid)).toEqual(["new-tab"]);
      });
    });

    describe("exceptions", () => {
      it("records nothing for an exception no response comes back for", async () => {
        const t = integrationSession();

        await expect(async () => {
          await t.get(t.devtoolsBoomPath());
        }).rejects.toThrow("devtools boom");
        expect(await entries()).toBeEmpty();
      });

      it("stamps the response rendered by Rails exception handling", async () => {
        const t = integrationSession();

        const envConfig = Trails.application!.envConfig();
        const original = envConfig["action_dispatch.show_exceptions"];
        try {
          envConfig["action_dispatch.show_exceptions"] = ":all";
          await t.get(t.devtoolsBoomPath());
          const id = t.response.headers.get("x-inertia-devtools-id");
          expect(t.response.status).toBe(500);
          expect(id).toMatch(Devtools.EntryStore.ID_FORMAT);
          const { __meta: meta, http } = (await Devtools.store().read(id!)) as unknown as Json;
          expect({ ...meta, ...http }).toInclude({
            status: 500,
            requestType: "http",
            responseBody: { status: "omitted", reason: "non-inertia-response" },
          });
        } finally {
          envConfig["action_dispatch.show_exceptions"] = original;
        }
      });
    });

    it("emits an empty route object when no Rails route handled the response", async () => {
      inDevelopment();
      const app = async (_env: unknown): Promise<RackResponse> => [
        401,
        { "content-type": "text/plain" },
        ["blocked"],
      ];
      const env = MockRequest.envFor("/blocked");
      const [, headers] = (await new Devtools.Middleware(app).call(env)) as never as [
        number,
        Record<string, string>,
      ];
      const id = headers["x-inertia-devtools-id"];
      expect((await Devtools.store().read(id))!.route).toEqual({
        name: null,
        uri: "",
        action: null,
      });
    });

    it("records a path that only starts like the read API", async () => {
      inDevelopment();
      const app = async (_env: unknown): Promise<RackResponse> => [
        404,
        { "content-type": "text/plain" },
        ["missing"],
      ];
      const env = MockRequest.envFor("/_inertia/devtoolsx");
      const [, headers] = (await new Devtools.Middleware(app).call(env)) as never as [
        number,
        Record<string, string>,
      ];
      expect(headers).toHaveKey("x-inertia-devtools-id");
    });

    it("skips a response whose headers a Rack app froze", async () => {
      inDevelopment();
      const app = async (_env: unknown): Promise<RackResponse> => [
        200,
        Object.freeze({ "content-type": "text/plain" }),
        ["ok"],
      ];
      const [, headers] = (await new Devtools.Middleware(app).call(
        MockRequest.envFor("/frozen"),
      )) as never as [number, Record<string, string>];
      expect(headers).not.toHaveKey("x-inertia-devtools-id");
      expect(await entries()).toBeEmpty();
    });

    it("never breaks the response when recording fails", async () => {
      const t = integrationSession();

      vi.spyOn(Devtools.EntryBuilder.prototype, "build").mockImplementation(() => {
        throw new RuntimeError("boom");
      });
      await t.get(t.devtoolsPropsPath());
      expect(t.response.status).toBe(200);
    });
  });
});
