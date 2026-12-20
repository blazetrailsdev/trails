import { describe, expect, it } from "vitest";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { include } from "@blazetrails/ruby-compat/include";
import { OmniAuth } from "@blazetrails/omniauth";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";

await rbFRequire(Devise.loadPath, "devise/omniauth");
const { Config, StrategyNotFound } = Devise.OmniAuth! as Required<typeof Devise.OmniAuth & object>;

type StrategyClass = { option(name: string, value?: unknown): unknown };

class MyStrategy {
  static {
    include(this, OmniAuth.Strategy);
  }
}

class NamedTestStrategy {
  static {
    include(this, OmniAuth.Strategy);
    (this as unknown as StrategyClass).option("name", "the_one");
  }
}

class UnNamedTestStrategy {
  static {
    include(this, OmniAuth.Strategy);
  }
}

describe("OmniAuthConfigTest", () => {
  it("strategy_name returns provider if no options given", () => {
    const config = new Config("facebook", [{}]);
    expect(config.strategyName).toBe("facebook");
  });

  it("strategy_name returns provider if no name option are given", () => {
    const config = new Config("facebook", [{ other: "option" }]);
    expect(config.strategyName).toBe("facebook");
  });

  it("returns name option when have a name", () => {
    const config = new Config("facebook", [{ name: "github" }]);
    expect(config.strategyName).toBe("github");
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("finds contrib strategies", () => {
    const config = new Config("facebook", [{}]);
    expect(config.strategyClass()).toBe(
      (OmniAuth.Strategies as unknown as Record<string, unknown>)["Facebook"],
    );
  });

  it("finds the strategy in OmniAuth's list by name", () => {
    const config = new Config("the_one", [{}]);
    expect(config.strategyClass()).toBe(NamedTestStrategy);
  });

  it("finds the strategy in OmniAuth's list by class name", () => {
    const config = new Config("un_named_test_strategy", [{}]);
    expect(config.strategyClass()).toBe(UnNamedTestStrategy);
  });

  it("raises an error if strategy cannot be found", () => {
    const config = new Config("my_other_strategy", [{}]);
    expect(() => config.strategyClass()).toThrow(StrategyNotFound);
  });

  it("allows the user to define a custom require path", () => {
    const config = new Config("my_strategy", [{ strategyClass: MyStrategy }]);
    const configClass = config.strategyClass();
    expect(configClass).toBe(MyStrategy);
  });
});
