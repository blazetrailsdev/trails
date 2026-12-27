import { beforeEach, describe, expect, it } from "vitest";
import { integrationSession, type Session } from "../test-helper.js";
import { withInertiaConfig, withForgeryProtection } from "../support/helper-module.js";
import { ActionController } from "@blazetrails/actionpack";
import { isPresent } from "@blazetrails/activesupport";

describe("Inertia::Request", () => {
  let t: Session;
  beforeEach(() => {
    t = integrationSession();
  });
  function setCookieHeader() {
    return Array(t.response.headers.get("Set-Cookie")).join("\n");
  }

  describe("it tests whether a call is an inertia call", () => {
    describe("it is an inertia call", () => {
      it("is expected to eq 202", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.inertiaRequestTestPath(), { headers: headers });
        expect(t.response.status).toBe(202);
      });
    });

    describe("it is not an inertia call", () => {
      it("is expected to eq 200", async () => {
        const headers = {};
        await t.get(t.inertiaRequestTestPath(), { headers: headers });
        expect(t.response.status).toBe(200);
      });
    });
  });

  describe("it tests whether a call is a partial inertia call", () => {
    describe("it is a partial inertia call", () => {
      it("is expected to eq 202", async () => {
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Partial-Component": "Component",
          "X-Inertia-Partial-Data": "foo,bar,baz",
        };
        await t.get(t.inertiaPartialRequestTestPath(), { headers: headers });
        expect(t.response.status).toBe(202);
      });
    });

    describe("it is not a partial inertia call", () => {
      it("is expected to eq 200", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.inertiaPartialRequestTestPath(), { headers: headers });
        expect(t.response.status).toBe(200);
      });
    });
  });

  describe("it tests error 404", () => {
    describe("it is a inertia call", () => {
      it("is expected to eq 404", async () => {
        const headers = { "X-Inertia": true };
        await t.get("/error_404", { headers: headers });
        expect(t.response.status).toBe(404);
      });
    });

    describe("it is not a inertia call", () => {
      it("is expected to eq 404", async () => {
        const headers = {};
        await t.get("/error_404", { headers: headers });
        expect(t.response.status).toBe(404);
      });
    });
  });

  describe("it tests error 500", () => {
    describe("it is a inertia call", () => {
      it("is expected to eq 500", async () => {
        const headers = { "X-Inertia": true };
        await t.get("/error_500", { headers: headers });
        expect(t.response.status).toBe(500);
      });
    });

    describe("it is not a inertia call", () => {
      it("is expected to eq 500", async () => {
        const headers = {};
        await t.get("/error_500", { headers: headers });
        expect(t.response.status).toBe(500);
      });
    });
  });

  describe("it tests media_type of the response", () => {
    describe("it is an inertia call", () => {
      it("is expected to eq 'application/json'", async () => {
        const headers = { "X-Inertia": true };
        await t.get(t.contentTypeTestPath(), { headers: headers });
        expect(t.response.mediaType).toBe("application/json");
      });
    });

    describe("it is not an inertia call", () => {
      it("is expected to eq 'text/html'", async () => {
        const headers = {};
        await t.get(t.contentTypeTestPath(), { headers: headers });
        expect(t.response.mediaType).toBe("text/html");
      });
    });

    describe("it is an XML request", () => {
      it("is expected to eq 'application/xml'", async () => {
        const headers = { accept: "application/xml" };
        await t.get(t.contentTypeTestPath(), { headers: headers });
        expect(t.response.mediaType).toBe("application/xml");
      });
    });
  });

  describe("it tests redirecting with responders gem", () => {
    it("is expected to eq 302", async () => {
      await t.post(t.redirectWithRespondersPath());
      expect(t.response.status).toBe(302);
    });
  });

  describe("CSRF", () => {
    describe("it sets the XSRF-TOKEN in the cookies", () => {
      describe("it is not an inertia call", () => {
        it("is expected to include('XSRF-TOKEN')", async () => {
          const headers = {};
          await withForgeryProtection(
            async () => await t.get(t.inertiaRequestTestPath(), { headers: headers }),
          );
          expect(t.response.cookies).toInclude("XSRF-TOKEN");
        });
      });

      describe("it is an inertia call", () => {
        it("is expected to include('XSRF-TOKEN')", async () => {
          const headers = { "X-Inertia": true };
          await withForgeryProtection(
            async () => await t.get(t.inertiaRequestTestPath(), { headers: headers }),
          );
          expect(t.response.cookies).toInclude("XSRF-TOKEN");
        });
      });

      describe("it is an XHR call that is not HTML", () => {
        it("is expected to include('XSRF-TOKEN')", async () => {
          const headers = { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" };
          await withForgeryProtection(
            async () => await t.get(t.inertiaRequestTestPath(), { headers: headers }),
          );
          expect(t.response.cookies).toInclude("XSRF-TOKEN");
        });
      });

      describe("it is neither an HTML nor an XHR call", () => {
        it("is expected not to include('XSRF-TOKEN')", async () => {
          const headers = { Accept: "image/png" };
          await withForgeryProtection(
            async () => await t.get(t.inertiaRequestTestPath(), { headers: headers }),
          );
          expect(t.response.cookies).not.toInclude("XSRF-TOKEN");
        });
      });
    });

    describe("when the forgery protection verification strategy is :header_only", () => {
      it("does not set the XSRF-TOKEN cookie", async () => {
        await withForgeryProtection(async () => {
          await t.get(t.headerOnlyCsrfTestPath());
          return expect(setCookieHeader()).not.toContain("XSRF-TOKEN");
        });
      });

      it("keeps setting the XSRF-TOKEN cookie for controllers on :header_or_legacy_token", async () => {
        await withForgeryProtection(async () => {
          await t.get(t.legacyTokenCsrfTestPath());
          return expect(isPresent(t.response.cookies["XSRF-TOKEN"])).toBeTruthy();
        });
      });
    });

    describe("xsrf_cookie_refresh configuration", () => {
      it("continues setting the XSRF-TOKEN cookie on repeated safe requests by default", async () => {
        await withForgeryProtection(async () => {
          await t.get(t.inertiaRequestTestPath());
          expect(setCookieHeader()).toContain("XSRF-TOKEN");
          await t.get(t.inertiaRequestTestPath());
          return expect(setCookieHeader()).toContain("XSRF-TOKEN");
        });
      });

      it("rewrites the XSRF-TOKEN cookie even on 304 Not Modified responses by default", async () => {
        await withForgeryProtection(async () => {
          await t.get(t.httpCacheTestPath());
          const etag = t.response.headers.get("ETag");
          await t.get(t.httpCacheTestPath(), { headers: { "If-None-Match": etag } });
          expect(t.response.status).toBe(304);
          return expect(setCookieHeader()).toContain("XSRF-TOKEN");
        });
      });

      describe("when xsrf_cookie_refresh is :lazy", () => {
        withInertiaConfig({ xsrfCookieRefresh: "lazy" });
        it("still sets the XSRF-TOKEN cookie on the first safe request", async () => {
          await withForgeryProtection(async () => {
            await t.get(t.inertiaRequestTestPath());
            return expect(setCookieHeader()).toContain("XSRF-TOKEN");
          });
        });

        it("trusts an existing XSRF-TOKEN cookie on repeated safe requests when the session is never loaded", async () => {
          await withForgeryProtection(async () => {
            await t.get(t.inertiaRequestTestPath());
            expect(setCookieHeader()).toContain("XSRF-TOKEN");
            await t.get(t.inertiaRequestTestPath());
            return expect(setCookieHeader()).toBeEmpty();
          });
        });

        it("blind-trusts a stale cookie on session-less safe requests until a session-loading request heals it", async () => {
          await withForgeryProtection(async () => {
            t.cookies.set("XSRF-TOKEN", "stale-token");
            await t.get(t.inertiaRequestTestPath());
            expect(setCookieHeader()).toBeEmpty();
            await expect(async () => {
              await t.post(t.submitFormToTestCsrfPath(), {
                headers: { "X-Inertia": true, "X-XSRF-Token": "stale-token" },
              });
            }).rejects.toThrow(ActionController.InvalidAuthenticityToken);
            await t.get(t.sessionLoadedRequestTestPath());
            return expect(setCookieHeader()).toContain("XSRF-TOKEN");
          });
        });

        it("does not rewrite the XSRF-TOKEN cookie on safe requests when the existing cookie can be validated", async () => {
          await withForgeryProtection(async () => {
            await t.get(t.sessionLoadedRequestTestPath());
            expect(setCookieHeader()).toContain("XSRF-TOKEN");
            await t.get(t.sessionLoadedRequestTestPath());
            return expect(setCookieHeader()).not.toContain("XSRF-TOKEN");
          });
        });

        it("refreshes the XSRF-TOKEN cookie on safe requests when an invalid cookie can be validated", async () => {
          await withForgeryProtection(async () => {
            t.cookies.set("XSRF-TOKEN", "stale-token");
            await t.get(t.sessionLoadedRequestTestPath());
            return expect(setCookieHeader()).toContain("XSRF-TOKEN");
          });
        });

        it("still refreshes the XSRF-TOKEN cookie on non-safe requests", async () => {
          await withForgeryProtection(async () => {
            await t.get(t.initializeSessionPath());
            const initialXsrfTokenCookie = t.response.cookies["XSRF-TOKEN"];
            await t.post(t.submitFormToTestCsrfPath(), {
              headers: { "X-Inertia": true, "X-XSRF-Token": initialXsrfTokenCookie },
            });
            return expect(setCookieHeader()).toContain("XSRF-TOKEN");
          });
        });

        describe("with HTTP conditional caching", () => {
          it("does not rewrite the XSRF-TOKEN cookie on a 304 when the cookie is valid", async () => {
            await withForgeryProtection(async () => {
              await t.get(t.httpCacheTestPath());
              expect(setCookieHeader()).toContain("XSRF-TOKEN");
              const etag = t.response.headers.get("ETag");
              await t.get(t.httpCacheTestPath(), { headers: { "If-None-Match": etag } });
              expect(t.response.status).toBe(304);
              return expect(setCookieHeader()).not.toContain("XSRF-TOKEN");
            });
          });

          it("refreshes a stale XSRF-TOKEN cookie even on a 304", async () => {
            await withForgeryProtection(async () => {
              await t.get(t.httpCacheTestPath());
              const etag = t.response.headers.get("ETag");
              t.cookies.set("XSRF-TOKEN", "stale-token");
              await t.get(t.httpCacheTestPath(), { headers: { "If-None-Match": etag } });
              expect(t.response.status).toBe(304);
              return expect(setCookieHeader()).toContain("XSRF-TOKEN");
            });
          });
        });
      });
    });

    describe("copying an X-XSRF-Token header (Inertia default) into the X-CSRF-Token header (Rails default)", () => {
      describe("it is an inertia call", () => {
        it("is expected to eq 'foo'", async () => {
          const headers = { "X-Inertia": true, "X-XSRF-Token": "foo" };
          await t.get(t.inertiaRequestTestPath(), { headers: headers });
          expect(t.request.headers.get("X-CSRF-Token")).toBe("foo");
        });
      });

      describe("it is not an inertia call", () => {
        it("is expected to eq 'foo'", async () => {
          const headers = { "X-XSRF-Token": "foo" };
          await t.get(t.inertiaRequestTestPath(), { headers: headers });
          expect(t.request.headers.get("X-CSRF-Token")).toBe("foo");
        });
      });
    });

    it("sets the XSRF-TOKEN cookie after the session is cleared during an inertia call", async () => {
      await withForgeryProtection(async () => {
        await t.get(t.initializeSessionPath());
        expect(t.response.status).toBe(200);
        const initialXsrfTokenCookie = t.response.cookies["XSRF-TOKEN"];
        await t.post(t.submitFormToTestCsrfPath(), {
          headers: { "X-Inertia": true, "X-XSRF-Token": initialXsrfTokenCookie },
        });
        expect(t.response.status).toBe(200);
        await t.delete(t.clearSessionPath(), {
          headers: { "X-Inertia": true, "X-XSRF-Token": initialXsrfTokenCookie },
        });
        expect(t.response.status).toBe(303);
        expect(t.response.headers.get("Location")).toBe(
          "http://www.example.com/initialize_session",
        );
        const postLogoutXsrfTokenCookie = t.response.cookies["XSRF-TOKEN"];
        expect(postLogoutXsrfTokenCookie).not.toBeNull();
        expect(postLogoutXsrfTokenCookie).not.toEqual(initialXsrfTokenCookie);
        await t.post(t.submitFormToTestCsrfPath(), {
          headers: { "X-Inertia": true, "X-XSRF-Token": postLogoutXsrfTokenCookie },
        });
        return expect(t.response.status).toBe(200);
      });
    });
  });

  describe("a non existent route", () => {
    it("raises a 404 exception", async () => {
      await expect(async () => {
        await t.get("/non_existent_route", { headers: { "X-Inertia": true } });
      }).rejects.toThrow(/No route matches/);
    });
  });
});
