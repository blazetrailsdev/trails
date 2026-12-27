import { afterEach, describe, expect, it, vi } from "vitest";
import { OmniAuth } from "@blazetrails/omniauth";
import { Facebook } from "@blazetrails/omniauth-facebook";
import { OpenID } from "@blazetrails/omniauth-openid";
import { include } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import "../test-helper.js";
import { OmniauthCallbacksController } from "../../lib/app/controllers/devise/omniauth-callbacks-controller.js";
import { Devise } from "../../lib/index.js";

class WiredTestStrategy {
  static {
    include(this, OmniAuth.Strategy);
  }
}

describe("Devise.omniauth", () => {
  afterEach(() => {
    delete Devise.omniauthConfigs["wired_test_strategy"];
  });

  it("builds a Devise::OmniAuth::Config once devise/omniauth is loaded", () => {
    const Config = Devise.OmniAuth!.Config!;
    expect(OmniAuth.config().pathPrefix).toBeNull();

    Devise.omniauth("wired_test_strategy", {});
    const config = Devise.omniauthConfigs["wired_test_strategy"] as InstanceType<typeof Config>;
    expect(config).toBeInstanceOf(Config);
    expect(config.strategyClass()).toBe(WiredTestStrategy);
    expect(config.strategy).toBeNull();
    const strategy = {};
    config.setStrategy(strategy);
    expect(config.strategy).toBe(strategy);
  });

  it("resolves the :facebook provider's strategy", () => {
    const Config = Devise.OmniAuth!.Config!;
    const options = { scope: "email,offline_access" };
    expect(new Config("facebook", []).strategyClass()).toBe(Facebook);
    expect(new Config("facebook", ["APP_ID", "APP_SECRET", options]).strategyClass()).toBe(
      Facebook,
    );
  });

  it("resolves the :openid provider's strategy, named or not", () => {
    const Config = Devise.OmniAuth!.Config!;
    expect(new Config("openid", []).strategyClass()).toBe(OpenID);
    const options = { name: "google", identifier: "https://www.google.com/accounts/o8/id" };
    expect(new Config("openid", [options]).strategyClass()).toBe(OpenID);
  });
});

describe("OmniAuth.config.on_failure", () => {
  it("passes the request to the failure action", async () => {
    const app = vi.fn(async (_env: unknown) => [200, {}, []]);
    vi.spyOn(OmniauthCallbacksController, "action").mockReturnValueOnce(app as never);
    const env = { PATH_INFO: "/admin_area/auth/facebook/callback" };
    await rbProcCall(OmniAuth.config().onFailure(), env);
    expect(app).toHaveBeenCalledWith(env);
  });
});
