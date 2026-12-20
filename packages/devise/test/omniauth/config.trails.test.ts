import { afterEach, describe, expect, it } from "vitest";
import { OmniAuth } from "@blazetrails/omniauth";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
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
});
