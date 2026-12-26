import type { RackResponse } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { Middleware } from "../../lib/index.js";
import { integrationSession, parsedBody } from "../test-helper.js";
import { withInertiaConfig } from "../support/helper-module.js";
import { ActionController } from "@blazetrails/actionpack";
import { ActiveSupportJSON, isPresent } from "@blazetrails/activesupport";
import { MockRequest } from "@blazetrails/rack";
import { Thread } from "@blazetrails/ruby-compat/thread";

describe("InertiaRails::Middleware", () => {
  describe("the version is set", () => {
    withInertiaConfig({ version: "1.0" });
    it("tells the client with stale version to refresh", async () => {
      const t = integrationSession();

      await t.get(t.emptyTestPath(), {
        headers: { "X-Inertia": true, "X-Inertia-Version": "stale" },
      });
      expect(t.response.status).toBe(409);
      expect(t.response.headers.get("X-Inertia-Location")).toEqual(t.request.originalUrl);
      expect(t.response.headers.get("X-Inertia-Version")).toBe("1.0");
    });

    it("returns page when version is up to date", async () => {
      const t = integrationSession();

      await t.get(t.emptyTestPath(), {
        headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" },
      });
      expect(t.response.status).toBe(200);
    });

    it("returns response for non-inertia requests", async () => {
      const t = integrationSession();

      await t.get(t.emptyTestPath(), { headers: { "X-Inertia-Version": "stale" } });
      expect(t.response.status).toBe(200);
    });

    it("returns 404 on unknown route", async () => {
      const t = integrationSession();

      await expect(async () => {
        await t.get("/unknown_route", {
          headers: { "X-Inertia": true, "X-Inertia-Version": "1.0" },
        });
      }).rejects.toThrow(ActionController.RoutingError);
    });
  });

  describe("X-Inertia header on a non-Inertia controller", () => {
    withInertiaConfig({ version: "1.0" });
    it("ignores the header on an ActionController::API endpoint", async () => {
      const t = integrationSession();

      await t.get(t.apiTestPath());
      const baseline = t.response.status;
      await t.get(t.apiTestPath(), {
        headers: { "X-Inertia": true, "X-Inertia-Version": "stale" },
      });
      expect(t.response.status).toEqual(baseline);
    });
  });

  describe("session loading guard", () => {
    it("does not load the session when the request never accesses it", async () => {
      const t = integrationSession();

      await t.get(t.nonInertiafiedPath());
      expect(t.request.session.isLoaded()).toBe(false);
    });

    it("still cleans up inertia session keys when the session was loaded during the request", async () => {
      const t = integrationSession();

      await t.post(t.redirectWithInertiaErrorsPath());
      expect(isPresent(await t.session().get("inertia_errors"))).toBeTruthy();
      await t.get(t.emptyTestPath());
      expect(t.request.session.isLoaded()).toBe(true);
      expect(await t.session().get("inertia_errors")).toBeNil();
    });
  });

  describe("inertia session options with explicit redirect statuses", () => {
    for (const status of [303, 307, 308]) {
      it(`keeps inertia errors across a ${status} redirect`, async () => {
        const t = integrationSession();

        await t.post(t.redirectWithStatusAndInertiaErrorsPath({ status: status }), {
          headers: { "X-Inertia": true },
        });
        expect(t.response.status).toEqual(status);
        expect(isPresent(await t.session().get("inertia_errors"))).toBeTruthy();
        await t.get(t.response.headers.get("Location")!, { headers: { "X-Inertia": true } });
        expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: { uh: "oh" } }));
      });
    }
  });

  describe("a redirect with an explicit status that must not be rewritten", () => {
    for (const status of [303, 307, 308]) {
      it(`leaves an explicit ${status} as ${status}`, async () => {
        const t = integrationSession();

        await t.delete(t.redirectWithStatusAndInertiaErrorsPath({ status: status }), {
          headers: { "X-Inertia": true },
        });
        expect(t.response.status).toEqual(status);
      });
    }
  });

  describe("a redirect to an external (cross-origin) url", () => {
    describe("with an inertia request", () => {
      it("converts the redirect to a conflict response with the location header", async () => {
        const t = integrationSession();

        await t.get(t.externalRedirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(409);
        expect(t.response.headers.get("X-Inertia-Location")).toBe(
          "http://external-website.com/some_path",
        );
        expect(t.response.headers.get("Location")).toBeNil();
        expect(t.response.headers.get("Content-Type")).toBeNil();
        expect(t.response.body).toBeEmpty();
      });

      it("converts a route-level redirect", async () => {
        const t = integrationSession();

        await t.get(t.routeLevelRedirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(409);
        expect(t.response.headers.get("X-Inertia-Location")).toBe(
          "http://external-website.com/some_path",
        );
      });

      it("leaves a non-Inertia controller alone even with the header set", async () => {
        const t = integrationSession();

        await t.get(t.apiExternalRedirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(302);
        expect(t.response.headers.get("Location")).toBe("http://external-website.com/some_path");
        expect(t.response.headers.get("X-Inertia-Location")).toBeNil();
      });

      it("preserves other response headers such as Set-Cookie", async () => {
        const t = integrationSession();

        await t.get(t.externalRedirectWithCookieTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(409);
        expect(t.response.headers.get("X-Inertia-Location")).toBe(
          "http://external-website.com/some_path",
        );
        expect(t.cookies.get("external_cookie")).toBe("hello");
      });

      for (const method of ["put", "patch", "delete"] as const) {
        it(`converts a ${method.toUpperCase()} redirect to 409 instead of 303`, async () => {
          const t = integrationSession();

          await t[method](t.externalRedirectTestPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(409);
          expect(t.response.headers.get("X-Inertia-Location")).toBe(
            "http://external-website.com/some_path",
          );
        });
      }

      it("does not keep inertia session options, matching inertia_location semantics", async () => {
        const t = integrationSession();

        await t.post(t.externalRedirectWithInertiaErrorsTestPath(), {
          headers: { "X-Inertia": true },
        });
        expect(t.response.status).toBe(409);
        expect(await t.session().get("inertia_errors")).toBeNil();
      });

      it("does not convert a same-origin redirect", async () => {
        const t = integrationSession();

        await t.get(t.sameOriginRedirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(302);
        expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      });

      for (const status of [307, 308]) {
        it(`does not convert a method-preserving (${status}) redirect`, async () => {
          const t = integrationSession();

          await t.get(
            t.locationHeaderTestPath({
              url: "http://external-website.com/some_path",
              status: status,
            }),
            { headers: { "X-Inertia": true } },
          );
          expect(t.response.status).toEqual(status);
          expect(t.response.headers.get("Location")).toBe("http://external-website.com/some_path");
          expect(t.response.headers.get("X-Inertia-Location")).toBeNil();
        });
      }

      for (const status of [301, 303]) {
        it(`converts a ${status} redirect`, async () => {
          const t = integrationSession();

          await t.get(
            t.locationHeaderTestPath({
              url: "http://external-website.com/some_path",
              status: status,
            }),
            { headers: { "X-Inertia": true } },
          );
          expect(t.response.status).toBe(409);
          expect(t.response.headers.get("X-Inertia-Location")).toBe(
            "http://external-website.com/some_path",
          );
        });
      }

      it("does not convert a non-redirect response with a location header", async () => {
        const t = integrationSession();

        await t.get(
          t.locationHeaderTestPath({ url: "http://external-website.com/some_path", status: 200 }),
          { headers: { "X-Inertia": true } },
        );
        expect(t.response.status).toBe(200);
      });

      describe("by Location origin", () => {
        for (const location of [
          "http://www.example.com:8080/empty_test",
          "https://www.example.com/empty_test",
          "//external-website.com/some_path",
        ]) {
          it(`converts a redirect to ${location}`, async () => {
            const t = integrationSession();

            await t.get(t.locationHeaderTestPath({ url: location }), {
              headers: { "X-Inertia": true },
            });
            expect(t.response.status).toBe(409);
            expect(t.response.headers.get("X-Inertia-Location")).toEqual(location);
          });
        }

        for (const location of [
          "//www.example.com/empty_test",
          "/empty_test",
          "http://www.example.com:80/empty_test",
          "http://WWW.EXAMPLE.COM/empty_test",
          "http://exa mple.com/path",
        ]) {
          it(`does not convert a redirect to ${location}`, async () => {
            const t = integrationSession();

            await t.get(t.locationHeaderTestPath({ url: location }), {
              headers: { "X-Inertia": true },
            });
            expect(t.response.status).toBe(302);
            expect(t.response.headers.get("Location")).toEqual(location);
          });
        }

        it("converts a scheme-relative redirect to the same host when the request port differs", async () => {
          const t = integrationSession();

          await t.get(
            `http://www.example.com:8080${t.locationHeaderTestPath({ url: "//www.example.com/empty_test" })}`,
            { headers: { "X-Inertia": true } },
          );
          expect(t.response.status).toBe(409);
        });

        it("does not convert a redirect without a location", async () => {
          const t = integrationSession();

          await t.get(t.locationHeaderTestPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(302);
        });
      });

      describe("when the asset version is stale", () => {
        withInertiaConfig({ version: "1.0" });
        it("prefers the external redirect over a forced refresh", async () => {
          const t = integrationSession();

          await t.get(t.externalRedirectTestPath(), {
            headers: { "X-Inertia": true, "X-Inertia-Version": "stale" },
          });
          expect(t.response.status).toBe(409);
          expect(t.response.headers.get("X-Inertia-Location")).toBe(
            "http://external-website.com/some_path",
          );
        });
      });

      describe("when conversion is disabled", () => {
        withInertiaConfig({ convertExternalRedirects: false });
        it("does not convert the redirect", async () => {
          const t = integrationSession();

          await t.get(t.externalRedirectTestPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toBe("http://external-website.com/some_path");
        });
      });

      describe("when conversion is disabled for a specific controller", () => {
        it("does not convert the redirect", async () => {
          const t = integrationSession();

          await t.get(t.optOutExternalRedirectTestPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toBe("http://external-website.com/some_path");
        });
      });
    });

    describe("with a non-inertia request", () => {
      it("does not convert the redirect", async () => {
        const t = integrationSession();

        await t.get(t.externalRedirectTestPath());
        expect(t.response.status).toBe(302);
        expect(t.response.headers.get("Location")).toBe("http://external-website.com/some_path");
      });
    });
  });

  describe("a redirect to a url with a fragment", () => {
    it("leaves the redirect untouched by default", async () => {
      const t = integrationSession();

      const inertiaHeaders = { "X-Inertia": true };
      await t.post(t.fragmentRedirectTestPath(), { headers: inertiaHeaders });
      expect(t.response.status).toBe(302);
    });

    describe("when conversion is enabled", () => {
      withInertiaConfig({ convertFragmentRedirects: true });
      it("hands the redirect to the client, keeping errors and flash for the follow-up visit", async () => {
        const t = integrationSession();

        const inertiaHeaders = { "X-Inertia": true };
        await t.post(t.fragmentRedirectTestPath(), { headers: inertiaHeaders });
        expect(t.response.status).toBe(409);
        expect(t.response.headers.get("X-Inertia-Redirect")).toEqual(`${t.emptyTestUrl()}#section`);
        await t.get(t.response.headers.get("X-Inertia-Redirect")!, { headers: inertiaHeaders });
        expect(parsedBody(t).props.errors).toEqual({ uh: "oh" });
        expect(parsedBody(t).flash).toEqual({ notice: "Saved!" });
      });

      it("does not convert a method-preserving redirect", async () => {
        const t = integrationSession();

        const inertiaHeaders = { "X-Inertia": true };
        await t.get(t.locationHeaderTestPath({ url: "/empty_test#section", status: 307 }), {
          headers: inertiaHeaders,
        });
        expect(t.response.status).toBe(307);
      });

      it("does not convert a redirect for a prefetch request", async () => {
        const t = integrationSession();

        const inertiaHeaders = { "X-Inertia": true };
        await t.post(t.fragmentRedirectTestPath(), {
          headers: { ...inertiaHeaders, Purpose: "prefetch" },
        });
        expect(t.response.status).toBe(302);
      });

      describe("when external redirect conversion is disabled", () => {
        withInertiaConfig({ convertExternalRedirects: false });
        it("leaves an external redirect untouched", async () => {
          const t = integrationSession();

          const inertiaHeaders = { "X-Inertia": true };
          await t.get(
            t.locationHeaderTestPath({ url: "http://external-website.com/some_path#section" }),
            { headers: inertiaHeaders },
          );
          expect(t.response.status).toBe(302);
        });
      });
    });
  });

  describe("a redirect status was passed with an http method that preserves itself on 302 redirect", () => {
    describe("PUT", () => {
      it("is expected to eq 303", async () => {
        const t = integrationSession();
        await t.put(t.redirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(303);
      });
    });

    describe("PATCH", () => {
      it("is expected to eq 303", async () => {
        const t = integrationSession();
        await t.patch(t.redirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(303);
      });
    });

    describe("DELETE", () => {
      it("is expected to eq 303", async () => {
        const t = integrationSession();
        await t.delete(t.redirectTestPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(303);
      });
    });

    it("is thread safe", async () => {
      const t = integrationSession();

      const redirectPath = t.redirectTestPath();
      const emptyPath = t.emptyTestPath();
      const deleteRequestProc = () =>
        integrationSession().delete(redirectPath, { headers: { "X-Inertia": true } });
      const getRequestProc = () => integrationSession().get(emptyPath);
      const statuses: unknown[] = [];
      const threads: Thread[] = [];
      for (let i = 0; i < 100; i++) {
        threads.push(new Thread(async () => statuses.push(await deleteRequestProc())));
        threads.push(new Thread(async () => getRequestProc()));
      }
      for (const thread of threads) await thread.join();
      expect([...new Set(statuses)]).toEqual([303]);
    });
  });

  describe("converting a bare Rack response", () => {
    it("moves the location into X-Inertia-Location, drops content headers, and closes the body", async () => {
      const body = {
        closed: false,
        each() {},
        close() {
          return (this.closed = true);
        },
        isClosed() {
          return this.closed;
        },
      };
      const headers = {
        location: "http://external-website.com/some_path",
        "content-type": "text/html",
        "content-length": "42",
        "set-cookie": "key=value",
      };
      const app = async (_env: unknown): Promise<RackResponse> => [302, headers, body as never];
      const session = new (class {
        isLoaded() {
          return false;
        }
      })();
      const env = MockRequest.envFor("http://www.example.com/articles", {
        HTTP_X_INERTIA: "true",
        "rack.session": session,
      });
      const [status, responseHeaders, responseBody] = await new Middleware(app).call(env);
      expect(status).toBe(409);
      expect(responseHeaders).toEqual({
        "x-inertia-location": "http://external-website.com/some_path",
        "set-cookie": "key=value",
      });
      expect(responseBody).toEqual([]);
      expect(body.isClosed()).toBe(true);
    });
  });
});
