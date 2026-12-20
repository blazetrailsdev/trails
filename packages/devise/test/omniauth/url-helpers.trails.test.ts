import { describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("Devise::OmniAuth::UrlHelpers", () => {
  const routes = {
    userGoogleOauth2OmniauthAuthorizePath: (...args: unknown[]) => ["authorize_path", ...args],
    userGoogleOauth2OmniauthAuthorizeUrl: (...args: unknown[]) => ["authorize_url", ...args],
    userGoogleOauth2OmniauthCallbackPath: (...args: unknown[]) => ["callback_path", ...args],
    userGoogleOauth2OmniauthCallbackUrl: (...args: unknown[]) => ["callback_url", ...args],
  };

  class Host {
    static {
      include(this, Devise.OmniAuth!.UrlHelpers!);
    }

    _deviseRouteContext(): unknown {
      return routes;
    }
  }

  type Helpers = Record<string, (...args: unknown[]) => unknown>;
  const host = new Host() as unknown as Helpers;

  it("dispatches each helper to the scoped provider route on the route context", () => {
    expect(host.omniauthAuthorizePath("user", "google_oauth2", { param: 1 })).toEqual([
      "authorize_path",
      { param: 1 },
    ]);
    expect(host.omniauthAuthorizeUrl(new User(), "google_oauth2")).toEqual(["authorize_url"]);
    expect(host.omniauthCallbackPath("user", "google_oauth2")).toEqual(["callback_path"]);
    expect(host.omniauthCallbackUrl("user", "google_oauth2")).toEqual(["callback_url"]);
  });

  it("raises NoMethodError for a provider with no route", () => {
    expect(() => host.omniauthAuthorizePath("user", "github")).toThrow(NoMethodError);
  });
});
