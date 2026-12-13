import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { minutes, seconds } from "@blazetrails/activesupport";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { Time } from "@blazetrails/date";
import { hashAref, hashDelete } from "@blazetrails/ruby-compat/hash";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { storeTranslations, swap, teardown } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const isAuthenticated = (scope: string) => (t.warden() as WardenProxy).isAuthenticated(scope);
const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await teardown(t);
});

describe("SessionTimeoutTest", () => {
  const userSession = () =>
    (t.controller as unknown as { userSession(): Promise<object> }).userSession();

  async function lastRequestAt(): Promise<unknown> {
    return hashAref(await userSession(), "last_request_at");
  }

  it("set last request at in user session after each request", async () => {
    await t.signInAsUser();
    expect(await lastRequestAt()).not.toBeNil();

    hashDelete(await userSession(), "last_request_at");
    await t.get(t.usersPath());
    expect(await lastRequestAt()).not.toBeNil();
  });

  it("set last request at in user session after each request is skipped if tracking is disabled", async () => {
    await t.signInAsUser();
    const oldLastRequest = await lastRequestAt();
    expect(await lastRequestAt()).not.toBeNil();

    await t.get(t.usersPath(), { headers: { "devise.skip_trackable": true } });
    expect(await lastRequestAt()).toEqual(oldLastRequest);
  });

  it("does not set last request at in user session after each request if timeoutable is disabled", async () => {
    await t.signInAsUser();
    const oldLastRequest = await lastRequestAt();
    expect(await lastRequestAt()).not.toBeNil();

    const newTime = seconds(2).fromNow().utc();
    vi.spyOn(Time, "now").mockReturnValue(newTime);

    await t.get(t.usersPath(), { headers: { "devise.skip_timeoutable": true } });
    expect(await lastRequestAt()).toEqual(oldLastRequest);
  });

  it("does not time out user session before default limit time", async () => {
    await t.signInAsUser();
    t.assertResponse(":success");
    expect(await isAuthenticated("user")).toBeTruthy();

    await t.get(t.usersPath());
    t.assertResponse(":success");
    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("time out user session after default limit time when sign_out_all_scopes is false", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      await t.signInAsAdmin();

      const user = await t.signInAsUser();
      await t.get(t.expireUserPath(user));
      expect(await lastRequestAt()).not.toBeNil();

      await t.get(t.usersPath());
      t.assertRedirectedTo(t.usersPath());
      expect(await isAuthenticated("user")).toBeFalsy();
      expect(await isAuthenticated("admin")).toBeTruthy();
    });
  });

  it("time out all sessions after default limit time when sign_out_all_scopes is true", async () => {
    await swap(Devise, { signOutAllScopes: true }, async () => {
      await t.signInAsAdmin();

      const user = await t.signInAsUser();
      await t.get(t.expireUserPath(user));
      expect(await lastRequestAt()).not.toBeNil();

      await t.get(t.rootPath());
      expect(await isAuthenticated("user")).toBeFalsy();
      expect(await isAuthenticated("admin")).toBeFalsy();
    });
  });

  it("time out user session after default limit time and redirect to latest get request", async () => {
    const user = await t.signInAsUser();
    await t.get(t.editFormUserPath(user), { headers: t.requestHeaders() });
    await t.followRedirects(t.editFormUserPath(user));

    await t.submitForm(t.findButton("Update"));
    await t.signInAsUser();

    expect(t._recordedUrl).toEqual(t.editFormUserUrl(user));
  });

  it("time out on non-GET request does not redirect to an external host supplied via the referer", async () => {
    const user = await t.signInAsUser();
    await t.get(t.expireUserPath(user));

    await t.put(t.updateFormUserPath(user), {
      headers: { HTTP_REFERER: "http://evil.example/phishing" },
    });

    t.assertResponse(":redirect");
    t.assertRedirectedTo("/phishing");
  });

  it("time out on non-GET request with an opaque referer falls back to the sign in page", async () => {
    const user = await t.signInAsUser();
    await t.get(t.expireUserPath(user));

    await t.put(t.updateFormUserPath(user), { headers: { HTTP_REFERER: "javascript:alert(1)" } });

    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.newUserSessionPath());
  });

  it("time out is not triggered on sign out", async () => {
    const user = await t.signInAsUser();
    await t.get(t.expireUserPath(user));

    await t.delete(t.destroyUserSessionPath());

    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.rootPath());
    await t.followRedirectBang();
    expect(text()).toContain("Signed out successfully");
  });

  it("expired session is not extended by sign in page", async () => {
    const user = await t.signInAsUser();
    await t.get(t.expireUserPath(user));
    expect(await isAuthenticated("user")).toBeTruthy();

    await t.get("/users/sign-in");
    t.assertRedirectedTo("/users/sign-in");
    await t.followRedirectBang();

    t.assertResponse(":success");
    expect(text()).toContain("Log in");
    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("time out is not triggered on sign in", async () => {
    const user = await t.signInAsUser();
    await t.get(t.expireUserPath(user));

    await t.post("/users/sign-in", { params: { email: user.email, password: "123456" } });

    t.assertResponse(":redirect");
    await t.followRedirectBang();
    expect(text()).toContain("You are signed in");
  });

  it("user configured timeout limit", async () => {
    await swap(Devise, { timeoutIn: minutes(8) }, async () => {
      const user = await t.signInAsUser();

      await t.get(t.usersPath());
      expect(await lastRequestAt()).not.toBeNil();
      t.assertResponse(":success");
      expect(await isAuthenticated("user")).toBeTruthy();

      await t.get(t.expireUserPath(user));
      await t.get(t.usersPath());
      t.assertRedirectedTo(t.usersPath());
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("error message with i18n", async () => {
    const translations = { devise: { failure: { user: { timeout: "Session expired!" } } } };
    await storeTranslations("en", translations, async () => {
      const user = await t.signInAsUser();

      await t.get(t.expireUserPath(user));
      await t.get(t.rootPath());
      await t.followRedirectBang();
      expect(text()).toContain("Session expired!");
    });
  });

  it("error message with i18n with double redirect", async () => {
    const translations = { devise: { failure: { user: { timeout: "Session expired!" } } } };
    await storeTranslations("en", translations, async () => {
      const user = await t.signInAsUser();

      await t.get(t.expireUserPath(user));
      await t.get(t.usersPath());
      await t.followRedirectBang();
      await t.followRedirectBang();
      expect(text()).toContain("Session expired!");
    });
  });

  it("error message redirect respects i18n locale set", async () => {
    const user = await t.signInAsUser();

    await t.get(t.expireUserPath(user));
    await t.get(t.rootPath({ locale: "pt-BR" }));
    await t.followRedirectBang();

    expect(text()).toContain(
      "Sua sessão expirou. Por favor faça o login novamente para continuar.",
    );
    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("time out not triggered if remembered", async () => {
    const user = await t.signInAsUser({ rememberMe: true });
    await t.get(t.expireUserPath(user));
    expect(await lastRequestAt()).not.toBeNil();

    await t.get(t.usersPath());
    t.assertResponse(":success");
    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("does not crash when the last_request_at is a String", async () => {
    const user = await t.signInAsUser();

    await assertNothingRaised(async () => {
      await t.get(t.editFormUserPath(user, { last_request_at: Time.now().utc().toS() }));
      await t.get(t.usersPath());
    });
  });
});
