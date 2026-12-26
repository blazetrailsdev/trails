import { describe, expect, it } from "vitest";
import { integrationSession } from "../test-helper.js";
import { withInertiaConfig } from "../support/helper-module.js";

describe("InertiaRails::Response", () => {
  describe("inertia location response", () => {
    describe("with an inertia request", () => {
      it("returns a conflict response with the location header", async () => {
        const t = integrationSession();

        await t.get(t.myLocationPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(409);
        expect(t.response.headers.get("X-Inertia-Location")).toEqual(t.emptyTestPath());
        expect(t.response.headers.get("Location")).toBeNil();
        expect(t.response.body).toBeEmpty();
      });

      it("returns a conflict response for an external url", async () => {
        const t = integrationSession();

        await t.get(t.myExternalLocationPath(), { headers: { "X-Inertia": true } });
        expect(t.response.status).toBe(409);
        expect(t.response.headers.get("X-Inertia-Location")).toBe(
          "http://external-website.com/some_path",
        );
        expect(t.response.headers.get("Location")).toBeNil();
      });

      describe("when the asset version is stale", () => {
        withInertiaConfig({ version: "1.0" });
        it("is not overridden by a forced refresh", async () => {
          const t = integrationSession();

          await t.get(t.myLocationPath(), {
            headers: { "X-Inertia": true, "X-Inertia-Version": "stale" },
          });
          expect(t.response.status).toBe(409);
          expect(t.response.headers.get("X-Inertia-Location")).toEqual(t.emptyTestPath());
        });
      });
    });

    describe("with a non-inertia request", () => {
      it("redirects to the url", async () => {
        const t = integrationSession();

        await t.get(t.myLocationPath());
        expect(t.response.status).toBe(302);
        expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
        expect(t.response.headers.get("X-Inertia-Location")).toBeNil();
      });

      it("redirects to an external url", async () => {
        const t = integrationSession();

        await t.get(t.myExternalLocationPath());
        expect(t.response.status).toBe(302);
        expect(t.response.headers.get("Location")).toBe("http://external-website.com/some_path");
        expect(t.response.headers.get("X-Inertia-Location")).toBeNil();
      });
    });
  });

  describe("redirect_to", () => {
    describe("with an [:inertia][:errors] option", () => {
      describe("with a get request", () => {
        it("adds :inertia_errors to the session", async () => {
          const t = integrationSession();

          await t.get(t.redirectWithInertiaErrorsPath());
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
          expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
        });
      });

      describe("with a post request", () => {
        it("adds :inertia_errors to the session", async () => {
          const t = integrationSession();

          await t.post(t.redirectWithInertiaErrorsPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
          expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
        });

        it("serializes :inertia_errors to the session", async () => {
          const t = integrationSession();

          await t.post(t.redirectWithInertiaErrorObjectPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
          expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
        });
      });
    });

    describe("with an [:inertia][:full_page] option", () => {
      describe("with an inertia request", () => {
        it("converts the redirect to a conflict response with the location header", async () => {
          const t = integrationSession();

          await t.get(t.fullPageRedirectTestPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(409);
          expect(t.response.headers.get("X-Inertia-Location")).toEqual(t.emptyTestUrl());
          expect(t.response.headers.get("Location")).toBeNil();
        });

        it("keeps cookies and flash set alongside the redirect", async () => {
          const t = integrationSession();

          await t.get(t.fullPageRedirectWithCookieTestPath(), { headers: { "X-Inertia": true } });
          expect(t.response.status).toBe(409);
          expect(t.cookies.get("full_page_cookie")).toBe("hello");
          expect((await t.flash()).get("notice")).toBe("converted");
        });

        describe("when automatic conversion is disabled", () => {
          withInertiaConfig({ convertExternalRedirects: false });
          it("still converts the redirect", async () => {
            const t = integrationSession();

            await t.get(t.fullPageRedirectTestPath(), { headers: { "X-Inertia": true } });
            expect(t.response.status).toBe(409);
            expect(t.response.headers.get("X-Inertia-Location")).toEqual(t.emptyTestUrl());
          });
        });

        describe("when the asset version is stale", () => {
          withInertiaConfig({ version: "1.0" });
          it("prefers the conversion over a forced refresh", async () => {
            const t = integrationSession();

            await t.get(t.fullPageRedirectTestPath(), {
              headers: { "X-Inertia": true, "X-Inertia-Version": "stale" },
            });
            expect(t.response.status).toBe(409);
            expect(t.response.headers.get("X-Inertia-Location")).toEqual(t.emptyTestUrl());
          });
        });
      });

      describe("with a non-inertia request", () => {
        it("redirects normally", async () => {
          const t = integrationSession();

          await t.get(t.fullPageRedirectTestPath());
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
        });
      });

      it("raises for a method-preserving redirect status", async () => {
        const t = integrationSession();

        await expect(async () => {
          await t.get(t.invalidFullPageRedirectTestPath(), { headers: { "X-Inertia": true } });
        }).rejects.toThrow(/full_page: true/);
      });
    });
  });

  describe("redirect_back", () => {
    describe("with an [:inertia][:errors] option", () => {
      describe("with a post request", () => {
        it("adds :inertia_errors to the session", async () => {
          const t = integrationSession();

          await t.post(t.redirectBackWithInertiaErrorsPath(), {
            headers: { "X-Inertia": true, HTTP_REFERER: "http://www.example.com/current-path" },
          });
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toBe("http://www.example.com/current-path");
          expect(await t.session().get("inertia_errors")).toInclude({ go: "back!" });
        });
      });
    });
  });

  describe("redirect_back_or_to", () => {
    describe("with an [:inertia][:errors] option", () => {
      describe("with a post request", () => {
        it("adds :inertia_errors to the session", async () => {
          const t = integrationSession();

          await t.post(t.redirectBackOrToWithInertiaErrorsPath(), {
            headers: { "X-Inertia": true, HTTP_REFERER: "http://www.example.com/current-path" },
          });
          expect(t.response.status).toBe(302);
          expect(t.response.headers.get("Location")).toBe("http://www.example.com/current-path");
          expect(await t.session().get("inertia_errors")).toInclude({ go: "back!" });
        });
      });
    });
  });
});
