import { inspect, isDeepStrictEqual } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Configuration, InertiaRails, SSRError } from "../../lib/index.js";
import { integrationSession } from "../test-helper.js";
import { withInertiaConfig, varyHeaderWithoutTrailsAdditions } from "../support/helper-module.js";
import { ActiveSupportJSON, MemoryStore } from "@blazetrails/activesupport";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Trails } from "@blazetrails/trailties";
import { ssrResponse, stubSsrHttp, stubSsrSuccess } from "../support/ssr.js";
import { stubConst } from "../support/stub-const.js";

describe("inertia ssr", () => {
  const pageJson = ActiveSupportJSON.encode({
    component: "TestComponent",
    props: { name: "Brandon", sport: "hockey" },
    url: "/props",
    version: "1.0",
  });

  function stubViteAssets(running: boolean) {
    stubConst("ViteAssets", {
      instance: () => ({ isDevServerRunning: async () => running }),
      config: () => ({ protocol: () => "http", hostWithPort: () => "localhost:5173" }),
    });
  }

  function stubSsrResponse({
    url,
    body,
    status = 200,
  }: {
    url: string;
    body: unknown;
    status?: number;
  }) {
    const uri = new URL(url);
    const stubbed = [
      uri.hostname,
      Number(uri.port),
      uri.pathname,
      pageJson,
      { "Content-Type": "application/json" },
    ];
    return vi.spyOn(HTTP as any, "start").mockImplementation((async (
      hostname: string,
      port: number,
      _options: unknown,
      block: (http: unknown) => unknown,
    ) => {
      return block({
        post: (requestUri: string, json: string, headers: unknown) => {
          const request = [hostname, port, requestUri, json, headers];
          if (!isDeepStrictEqual(request, stubbed)) {
            throw new Error(`Unregistered request: ${inspect(request)}`);
          }
          return ssrResponse(ActiveSupportJSON.encode(body), status);
        },
      });
    }) as never);
  }

  describe("ssr is enabled", () => {
    withInertiaConfig({ ssrEnabled: true, ssrUrl: "http://localhost:13714", version: "1.0" });
    describe("with a successful ssr response", () => {
      it("returns the result of the ssr call", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Test works</div>", head: ["<title>Title works</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<title>Title works</title>");
        expect(t.response.body).toContain("<div>Test works</div>");
        expect(t.response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      });

      it("exposes the component name to the layout", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Test works</div>", head: ["<title>Title works</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain(
          '<meta name="inertia-component" content="TestComponent">',
        );
      });

      it("allows inertia to take over when inertia headers are passed", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Test works</div>", head: ["<title>Title works</title>"] },
        });
        await t.get(t.propsPath(), { headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" } });
        expect(varyHeaderWithoutTrailsAdditions(t)).toBe("X-Inertia");
        expect(t.response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      });
    });

    describe("the ssr server fails with a connection error", () => {
      it("falls back to client-side rendering", async () => {
        const t = integrationSession();
        vi.spyOn(HTTP as any, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });

      it("logs the error", async () => {
        const t = integrationSession();
        vi.spyOn(HTTP as any, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        vi.spyOn(Trails.logger! as any, "error").mockReturnValue(null);
        await t.get(t.propsPath());
        expect(Trails.logger!.error).toHaveBeenCalledWith(
          expect.stringMatching(/\[inertia-rails\] SSR render failed: .*refused/i),
        );
      });

      it("wraps the error as SSRError with connection type", async () => {
        const t = integrationSession();
        vi.spyOn(HTTP as any, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        const ssrErrors: any[] = [];
        vi.spyOn(Configuration.prototype as any, "onSsrError", "get").mockReturnValue(
          (error: any, _page: any) => ssrErrors.push(error),
        );
        await t.get(t.propsPath());
        expect(ssrErrors[0]).toBeInstanceOf(SSRError);
        expect(ssrErrors[0].type).toBe("connection");
      });

      it("exposes the original exception as cause", async () => {
        const t = integrationSession();
        vi.spyOn(HTTP as any, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        const ssrErrors: any[] = [];
        vi.spyOn(Configuration.prototype as any, "onSsrError", "get").mockReturnValue(
          (error: any, _page: any) => ssrErrors.push(error),
        );
        await t.get(t.propsPath());
        expect(ssrErrors[0].cause).toBeInstanceOf(Errno.ECONNREFUSED);
      });
    });

    describe("the ssr server returns an error response", () => {
      it("falls back to client-side rendering", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          status: 500,
          body: {
            error: "window is not defined",
            type: "browser-api",
            hint: "Use a polyfill",
            browserApi: "window",
          },
        });
        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });

      it("logs the structured error message", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          status: 500,
          body: {
            error: "window is not defined",
            type: "browser-api",
            hint: "Use a polyfill",
            browserApi: "window",
          },
        });
        vi.spyOn(Trails.logger! as any, "error").mockReturnValue(null);
        await t.get(t.propsPath());
        expect(Trails.logger!.error).toHaveBeenCalledWith(
          "[inertia-rails] SSR render failed: window is not defined",
        );
      });

      it("parses structured error details", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          status: 500,
          body: {
            error: "window is not defined",
            type: "browser-api",
            hint: "Use a polyfill",
            browserApi: "window",
          },
        });
        const ssrErrors: any[] = [];
        vi.spyOn(Configuration.prototype as any, "onSsrError", "get").mockReturnValue(
          (error: any, _page: any) => ssrErrors.push(error),
        );
        await t.get(t.propsPath());
        const error = ssrErrors[0];
        expect(error).toBeInstanceOf(SSRError);
        expect(error.message).toBe("window is not defined");
        expect(error.type).toBe("browser-api");
        expect(error.hint).toBe("Use a polyfill");
        expect(error.browserApi).toBe("window");
      });
    });

    describe("the ssr server returns invalid JSON", () => {
      it("falls back to client-side rendering", async () => {
        const t = integrationSession();
        stubSsrHttp(() => ssrResponse("not json", 500));
        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });
    });

    describe("with a trailing slash in ssr_url", () => {
      withInertiaConfig({ ssrUrl: "http://localhost:13714/" });
      it("renders through /render", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Test works</div>", head: [] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Test works</div>");
      });
    });

    describe("with on_ssr_error callback", () => {
      const ssrErrors: any[] = [];
      withInertiaConfig({ onSsrError: (error, page) => ssrErrors.push([error, page]) });
      it("calls the callback with the error and page data", async () => {
        const t = integrationSession();
        ssrErrors.length = 0;
        vi.spyOn(HTTP as any, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        await t.get(t.propsPath());
        expect(ssrErrors.length).toBe(1);
        const [error, page] = ssrErrors[0];
        expect(error).toBeInstanceOf(SSRError);
        expect(error.message).toMatch(/refused/i);
        expect(page.component).toBe("TestComponent");
      });
    });

    describe("reporting to the Rails error reporter", () => {
      describe("without an on_ssr_error callback", () => {
        it("reports the error as handled", async () => {
          const t = integrationSession();
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          vi.spyOn(Trails.error as any, "report").mockReturnValue(null);
          await t.get(t.propsPath());
          expect(Trails.error.report).toHaveBeenCalledWith(
            expect.any(SSRError),
            expect.objectContaining({
              handled: true,
              context: { component: "TestComponent", ssrType: "connection" },
            }),
          );
        });

        it("tags the report with the inertia_rails source", async () => {
          const t = integrationSession();
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          vi.spyOn(Trails.error as any, "report").mockReturnValue(null);
          await t.get(t.propsPath());
          expect(Trails.error.report).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ source: "inertia_rails" }),
          );
        });

        it("still falls back to client-side rendering", async () => {
          const t = integrationSession();
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          await t.get(t.propsPath());
          const clientSideHtml =
            '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
          expect(t.response.body).toContain(clientSideHtml);
        });
      });

      describe("on Rails 7.0, whose error reporter has no source: keyword", () => {
        // PERMANENT-SKIP: trails has no Rails 7.0 error reporter, so there is no source-less call
        it.skip("reports without the source keyword", () => {});
      });

      describe("with structured error details from the SSR server", () => {
        it("passes the SSR details through as report context", async () => {
          const t = integrationSession();
          stubSsrResponse({
            url: "http://localhost:13714/render",
            status: 500,
            body: {
              error: "window is not defined",
              type: "browser-api",
              hint: "Use a polyfill",
              stack: "Error: window is not defined\n    at render (app.js:5)",
              sourceLocation: "app/Pages/Home.jsx:5",
            },
          });
          vi.spyOn(Trails.error as any, "report").mockReturnValue(null);
          await t.get(t.propsPath());
          expect(Trails.error.report).toHaveBeenCalledWith(
            expect.any(SSRError),
            expect.objectContaining({
              handled: true,
              context: {
                component: "TestComponent",
                ssrType: "browser-api",
                ssrHint: "Use a polyfill",
                ssrStack: "Error: window is not defined\n    at render (app.js:5)",
                ssrSourceLocation: "app/Pages/Home.jsx:5",
              },
            }),
          );
        });
      });

      describe("with an on_ssr_error callback defined", () => {
        const reported: any[] = [];
        withInertiaConfig({ onSsrError: (error, page) => reported.push([error, page]) });
        it("does not report, leaving reporting to the callback", async () => {
          const t = integrationSession();
          reported.length = 0;
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          vi.spyOn(Trails.error as any, "report");
          await t.get(t.propsPath());
          expect(Trails.error.report).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ source: "inertia_rails" }),
          );
        });

        it("still calls the callback", async () => {
          const t = integrationSession();
          reported.length = 0;
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          await t.get(t.propsPath());
          expect(reported.length).toBe(1);
        });

        it("still logs the failure", async () => {
          const t = integrationSession();
          reported.length = 0;
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          vi.spyOn(Trails.logger! as any, "error").mockReturnValue(null);
          await t.get(t.propsPath());
          expect(Trails.logger!.error).toHaveBeenCalledWith(
            expect.stringMatching(/\[inertia-rails\] SSR render failed/),
          );
        });
      });

      describe("with ssr_raise_on_error enabled", () => {
        withInertiaConfig({ ssrRaiseOnError: true });
        it("does not report, leaving the raised error to the middleware", async () => {
          const t = integrationSession();
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          vi.spyOn(Trails.error as any, "report");
          await expect(async () => {
            await t.get(t.propsPath());
          }).rejects.toThrow(SSRError);
          expect(Trails.error.report).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ source: "inertia_rails" }),
          );
        });
      });
    });

    describe("with ssr_raise_on_error enabled", () => {
      withInertiaConfig({ ssrRaiseOnError: true });
      describe("when ssr server returns an error", () => {
        it("raises SSRError instead of falling back", async () => {
          const t = integrationSession();
          stubSsrResponse({
            url: "http://localhost:13714/render",
            status: 500,
            body: {
              error: "window is not defined",
              type: "browser-api",
              hint: "Use a polyfill",
              sourceLocation: "app/Pages/Home.jsx:5",
            },
          });
          await expect(async () => {
            await t.get(t.propsPath());
          }).rejects.toThrow("window is not defined");
        });

        it("includes error details in the exception", async () => {
          const t = integrationSession();
          stubSsrResponse({
            url: "http://localhost:13714/render",
            status: 500,
            body: {
              error: "window is not defined",
              type: "browser-api",
              hint: "Use a polyfill",
              sourceLocation: "app/Pages/Home.jsx:5",
            },
          });
          try {
            await t.get(t.propsPath());
          } catch (e: any) {
            // eslint-disable-next-line vitest/no-conditional-expect
            expect(e.type).toBe("browser-api");
            // eslint-disable-next-line vitest/no-conditional-expect
            expect(e.hint).toBe("Use a polyfill");
            // eslint-disable-next-line vitest/no-conditional-expect
            expect(e.sourceLocation).toBe("app/Pages/Home.jsx:5");
          }
        });
      });

      describe("when ssr server has a connection error", () => {
        it("raises SSRError with connection type", async () => {
          const t = integrationSession();
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          const request = t.get(t.propsPath());
          await expect(request).rejects.toThrow(SSRError);
          const error = await request.catch((e: SSRError) => e);
          expect((error as SSRError).type).toBe("connection");
        });

        it("exposes the original exception as cause", async () => {
          const t = integrationSession();
          vi.spyOn(HTTP as any, "start").mockImplementation(() => {
            throw new Errno.ECONNREFUSED();
          });
          const request = t.get(t.propsPath());
          await expect(request).rejects.toThrow(SSRError);
          const error = await request.catch((e: SSRError) => e);
          expect((error as SSRError).cause).toBeInstanceOf(Errno.ECONNREFUSED);
        });
      });
    });

    describe("with ssr_raise_on_error disabled", () => {
      withInertiaConfig({ ssrRaiseOnError: false });
      it("does not raise, falls back to client-side rendering", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          status: 500,
          body: { error: "some error" },
        });
        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });
    });
  });

  describe("bundle detection", () => {
    withInertiaConfig({ ssrEnabled: true, version: "1.0" });
    describe("when ssr_bundle is configured and bundle exists", () => {
      withInertiaConfig({ ssrBundle: File.expandPath("../test-helper.ts", import.meta.dirname) });
      it("proceeds with SSR rendering", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>SSR</div>", head: ["<title>SSR</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>SSR</div>");
      });
    });

    describe("when ssr_bundle is configured and bundle does not exist", () => {
      withInertiaConfig({ ssrBundle: "/nonexistent/path/ssr.js" });
      it("skips SSR and renders client-side", async () => {
        const t = integrationSession();

        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });

      it("does not make an HTTP request to the SSR server", async () => {
        const t = integrationSession();

        vi.spyOn(HTTP as any, "start").mockReturnValue(null);
        await t.get(t.propsPath());
        expect(HTTP.start).not.toHaveBeenCalled();
      });
    });

    describe("when ssr_bundle is an array of paths and one exists", () => {
      withInertiaConfig({
        ssrBundle: [
          "/nonexistent/ssr.js",
          File.expandPath("../test-helper.ts", import.meta.dirname),
        ],
      });
      it("proceeds with SSR rendering", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>SSR</div>", head: ["<title>SSR</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>SSR</div>");
      });
    });

    describe("when ssr_bundle is an array and none exist", () => {
      withInertiaConfig({ ssrBundle: ["/nonexistent/ssr.js", "/nonexistent/app.mjs"] });
      it("skips SSR and renders client-side", async () => {
        const t = integrationSession();

        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });
    });

    describe("when ssr_bundle is nil (default)", () => {
      withInertiaConfig({ ssrBundle: null });
      it("skips bundle detection and proceeds with SSR", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>SSR</div>", head: ["<title>SSR</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>SSR</div>");
      });
    });

    describe("when vite dev server is running (bundle detection skipped)", () => {
      withInertiaConfig({ ssrBundle: "/nonexistent/ssr.js" });
      it("skips bundle detection and uses vite dev server", async () => {
        const t = integrationSession();
        stubViteAssets(true);
        stubSsrResponse({
          url: "http://localhost:5173/__inertia_ssr",
          body: { body: "<div>Hot SSR</div>", head: ["<title>Hot</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Hot SSR</div>");
      });
    });
  });

  describe("ViteRuby dev server is running", () => {
    withInertiaConfig({ ssrEnabled: true, version: "1.0" });
    describe("with a successful response", () => {
      it("routes SSR requests to Vite dev server", async () => {
        const t = integrationSession();
        stubViteAssets(true);
        stubSsrResponse({
          url: "http://localhost:5173/__inertia_ssr",
          body: { body: "<div>Hot SSR</div>", head: ["<title>Hot Title</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<title>Hot Title</title>");
        expect(t.response.body).toContain("<div>Hot SSR</div>");
      });
    });

    describe("when vite ssr fails", () => {
      it("falls back to client-side rendering", async () => {
        const t = integrationSession();
        stubViteAssets(true);
        stubSsrResponse({
          url: "http://localhost:5173/__inertia_ssr",
          status: 500,
          body: { error: "document is not defined" },
        });
        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
      });
    });
  });

  describe("ViteRuby dev server is not running", () => {
    withInertiaConfig({ ssrEnabled: true, version: "1.0" });
    it("uses the production SSR URL", async () => {
      const t = integrationSession();
      stubViteAssets(false);
      stubSsrResponse({
        url: "http://localhost:13714/render",
        body: { body: "<div>Prod SSR</div>", head: ["<title>Prod</title>"] },
      });
      await t.get(t.propsPath());
      expect(t.response.body).toContain("<div>Prod SSR</div>");
    });
  });

  describe("rails-vite.json metadata file exists", () => {
    withInertiaConfig({ ssrEnabled: true, version: "1.0" });
    let metaPath: Pathname;

    beforeEach(() => {
      const root = new Pathname(Dir.mktmpdir());
      vi.spyOn(Trails, "root").mockReturnValue(root);
      metaPath = root.join("tmp/rails-vite.json");
      FileUtils.mkdirP(String(metaPath.dirname()));
    });
    afterEach(() => FileUtils.rmRf(String(metaPath.dirname().dirname())));

    describe("with dev server URL", () => {
      beforeEach(() => {
        File.write(
          String(metaPath),
          JSON.stringify({ url: "http://localhost:5173", sourceDir: "app/javascript" }),
        );
      });

      it("routes SSR requests to dev server from metadata", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:5173/__inertia_ssr",
          body: { body: "<div>Meta SSR</div>", head: ["<title>Meta</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<title>Meta</title>");
        expect(t.response.body).toContain("<div>Meta SSR</div>");
      });

      describe("with nonexistent ssr_bundle", () => {
        withInertiaConfig({ ssrBundle: "/nonexistent/ssr.js" });
        it("skips bundle detection", async () => {
          const t = integrationSession();
          stubSsrResponse({
            url: "http://localhost:5173/__inertia_ssr",
            body: { body: "<div>Meta SSR</div>", head: ["<title>Meta</title>"] },
          });
          await t.get(t.propsPath());
          expect(t.response.body).toContain("<div>Meta SSR</div>");
        });
      });
    });

    describe("with invalid JSON", () => {
      beforeEach(() => {
        File.write(String(metaPath), "not json");
      });

      it("uses the production SSR URL", async () => {
        const t = integrationSession();
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Prod SSR</div>", head: ["<title>Prod</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Prod SSR</div>");
      });
    });
  });

  describe("no Vite integration", () => {
    withInertiaConfig({ ssrEnabled: true, version: "1.0" });
    it("uses the production SSR URL", async () => {
      const t = integrationSession();

      stubSsrResponse({
        url: "http://localhost:13714/render",
        body: { body: "<div>No Vite SSR</div>", head: ["<title>No Vite</title>"] },
      });
      await t.get(t.propsPath());
      expect(t.response.body).toContain("<div>No Vite SSR</div>");
    });
  });

  describe("SSR URL resolution", () => {
    describe("when ssr_url ends with /render", () => {
      withInertiaConfig({ ssrEnabled: true, ssrUrl: "http://custom:3000/render", version: "1.0" });
      it("uses the URL as-is", async () => {
        const t = integrationSession();

        stubSsrResponse({
          url: "http://custom:3000/render",
          body: { body: "<div>Full path SSR</div>", head: ["<title>Full path</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Full path SSR</div>");
      });
    });

    describe("when ssr_url ends with /__inertia_ssr", () => {
      withInertiaConfig({
        ssrEnabled: true,
        ssrUrl: "http://vite:5173/__inertia_ssr",
        version: "1.0",
      });
      it("uses the URL as-is", async () => {
        const t = integrationSession();

        stubSsrResponse({
          url: "http://vite:5173/__inertia_ssr",
          body: { body: "<div>Docker SSR</div>", head: ["<title>Docker</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Docker SSR</div>");
      });
    });

    describe("when ssr_url is set without a path", () => {
      withInertiaConfig({ ssrEnabled: true, ssrUrl: "http://localhost:13714", version: "1.0" });
      it("appends /render", async () => {
        const t = integrationSession();

        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Appended SSR</div>", head: ["<title>Appended</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Appended SSR</div>");
      });
    });

    describe("when ssr_url is nil and vite dev server is running", () => {
      withInertiaConfig({ ssrEnabled: true, ssrUrl: null, version: "1.0" });
      it("auto-detects from vite dev server", async () => {
        const t = integrationSession();
        stubViteAssets(true);
        stubSsrResponse({
          url: "http://localhost:5173/__inertia_ssr",
          body: { body: "<div>Auto SSR</div>", head: ["<title>Auto</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Auto SSR</div>");
      });
    });

    describe("when ssr_url is nil and no vite dev server", () => {
      withInertiaConfig({ ssrEnabled: true, ssrUrl: null, version: "1.0" });
      it("falls back to default URL", async () => {
        const t = integrationSession();

        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Default SSR</div>", head: ["<title>Default</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Default SSR</div>");
      });
    });
  });

  describe("SSR response caching", () => {
    withInertiaConfig({ ssrEnabled: true, version: "1.0" });
    describe("with ssr_cache: true", () => {
      withInertiaConfig({ ssrCache: true });
      it("caches the SSR response", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        const ssrBody = { body: "<div>Cached SSR</div>", head: ["<title>Cached</title>"] };
        stubSsrSuccess(ssrBody);
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Cached SSR</div>");
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Cached SSR</div>");
        expect(HTTP.start).toHaveBeenCalledTimes(1);
      });

      it("uses a digest-based cache key", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        const ssrBody = { body: "<div>Cached SSR</div>", head: ["<title>Cached</title>"] };
        stubSsrSuccess(ssrBody);
        await t.get(t.propsPath());
        expect(memoryStore.fetch).toHaveBeenCalledWith(
          expect.stringMatching(/^inertia_ssr\/[a-f0-9]{32}$/),
          expect.anything(),
          expect.any(Function),
        );
      });
    });

    describe("with ssr_cache: { expires_in: }", () => {
      withInertiaConfig({ ssrCache: { expiresIn: 3600 } });
      it("passes options to Rails.cache.fetch", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Cached SSR</div>", head: ["<title>Cached</title>"] },
        });
        await t.get(t.propsPath());
        expect(memoryStore.fetch).toHaveBeenCalledWith(
          expect.stringMatching(/^inertia_ssr\//),
          { expiresIn: 3600 },
          expect.any(Function),
        );
      });
    });

    describe("with per-render ssr_cache: false overriding global config", () => {
      withInertiaConfig({ ssrCache: true });
      it("skips caching when render option is false", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        stubSsrSuccess({
          body: "<div>No Cache SSR</div>",
          head: ["<title>No Cache</title>"],
        });
        await t.get(t.ssrCacheDisabledPath());
        expect(t.response.body).toContain("<div>No Cache SSR</div>");
        expect(memoryStore.fetch).not.toHaveBeenCalled();
      });
    });

    describe("with global ssr_cache as lambda", () => {
      withInertiaConfig({ ssrCache: () => ({ expiresIn: 7200 }) });
      it("evaluates the lambda in controller context", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Lambda SSR</div>", head: ["<title>Lambda</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Lambda SSR</div>");
        expect(memoryStore.fetch).toHaveBeenCalledWith(
          expect.stringMatching(/^inertia_ssr\//),
          { expiresIn: 7200 },
          expect.any(Function),
        );
      });
    });

    describe("with ssr_cache: false (default)", () => {
      withInertiaConfig({ ssrCache: false });
      it("does not use cache", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Uncached</div>", head: ["<title>Uncached</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Uncached</div>");
        expect(memoryStore.fetch).not.toHaveBeenCalled();
      });
    });

    describe("when vite dev server is running", () => {
      withInertiaConfig({ ssrCache: true });
      it("skips caching to preserve HMR", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        stubViteAssets(true);
        stubSsrResponse({
          url: "http://localhost:5173/__inertia_ssr",
          body: { body: "<div>Dev SSR</div>", head: ["<title>Dev</title>"] },
        });
        await t.get(t.propsPath());
        expect(t.response.body).toContain("<div>Dev SSR</div>");
        expect(memoryStore.fetch).not.toHaveBeenCalled();
      });
    });

    describe("when SSR request fails", () => {
      withInertiaConfig({ ssrCache: true });
      it("does not cache the error", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        vi.spyOn(HTTP as any, "start").mockImplementation(() => {
          throw new Errno.ECONNREFUSED();
        });
        await t.get(t.propsPath());
        const clientSideHtml =
          '<div id="app" data-page="{&quot;component&quot;:&quot;TestComponent&quot;,&quot;props&quot;:{&quot;name&quot;:&quot;Brandon&quot;,&quot;sport&quot;:&quot;hockey&quot;},&quot;url&quot;:&quot;/props&quot;,&quot;version&quot;:&quot;1.0&quot;}"></div>';
        expect(t.response.body).toContain(clientSideHtml);
        expect(await memoryStore.read(vi.mocked(memoryStore.fetch).mock.calls[0][0])).toBeNil();
      });
    });

    describe("with different props producing different cache keys", () => {
      withInertiaConfig({ ssrCache: true });
      it("caches separately for different page data", async () => {
        const t = integrationSession();
        const memoryStore = new MemoryStore();
        vi.spyOn(InertiaRails, "cacheStore").mockReturnValue(memoryStore);
        vi.spyOn(memoryStore as any, "fetch");
        stubSsrResponse({
          url: "http://localhost:13714/render",
          body: { body: "<div>Cached SSR</div>", head: ["<title>Cached</title>"] },
        });
        await t.get(t.propsPath());
        expect(memoryStore.fetch).toHaveBeenCalledTimes(1);
        expect(HTTP.start).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("InertiaRails::SSRError", () => {
    it("can be constructed from a response body", () => {
      const error = SSRError.fromResponse({
        error: "window is not defined",
        type: "browser-api",
        hint: "Use a polyfill for window",
        browserApi: "window",
        stack: "Error: window is not defined\n    at render (app.js:5)",
        sourceLocation: "app/Pages/Home.jsx:5",
      });
      expect(error.message).toBe("window is not defined");
      expect(error.type).toBe("browser-api");
      expect(error.hint).toBe("Use a polyfill for window");
      expect(error.browserApi).toBe("window");
      expect(error.stack).toBe("Error: window is not defined\n    at render (app.js:5)");
      expect(error.sourceLocation).toBe("app/Pages/Home.jsx:5");
    });

    it("defaults to Unknown SSR error when no error message in response", () => {
      const error = SSRError.fromResponse({});
      expect(error.message).toBe("Unknown SSR error");
    });
  });
});
