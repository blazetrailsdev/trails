import { describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Strategies } from "../lib/strategies.js";
import { Base } from "../lib/strategies/base.js";

describe("Warden::Strategies", () => {
  it("should let me add a strategy via a block", () => {
    Strategies.add("strategy1", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {
        this.successBang("foo");
      });
    });
    expect(rbModAncestors(Strategies.aref("strategy1")!)).toContain(Base);
  });

  it("should raise an error if I add a strategy via a block, that does not have an authenticate! method", () => {
    expect(() => {
      Strategies.add("strategy2", null, function () {});
    }).toThrow(NoMethodError);
  });

  it("should raise an error if I add a strategy that does not extend Warden::Strategies::Base", () => {
    const nonBase = class {
      authenticateBang(): void {}
    };
    expect(() => {
      Strategies.add("strategyNonBase", nonBase);
    }).toThrow(/is not a Warden::Strategies::Base/);
  });

  it("should allow me to get access to a particular strategy", () => {
    Strategies.add("strategy3", null, function () {
      rbModDefineMethod(this, "authenticateBang", function () {});
    });
    const strategy = Strategies.aref("strategy3");
    expect(strategy).not.toBeNull();
    expect(rbModAncestors(strategy!)).toContain(Base);
  });

  it("should allow me to add a strategy with the required methods", () => {
    class MyStrategy extends Base {
      authenticateBang(): void {}
    }

    expect(() => {
      Strategies.add("strategy4", MyStrategy);
    }).not.toThrow();
  });

  it("should not allow a strategy that does not have an authenticate! method", () => {
    class MyOtherStrategy {}
    expect(() => {
      Strategies.add("strategy5", MyOtherStrategy);
    }).toThrow(NoMethodError);
  });

  it("should allow me to change a class when providing a block and class", () => {
    class MyStrategy extends Base {}

    Strategies.add("foo", MyStrategy, function () {
      rbModDefineMethod(this, "authenticateBang", function () {});
    });

    expect(rbModAncestors(Strategies.aref("foo")!)).toContain(MyStrategy);
  });

  it("should allow me to update a previously given strategy", () => {
    class MyStrategy extends Base {
      authenticateBang(): void {}
    }

    Strategies.add("strategy6", MyStrategy);

    const newModule = {};
    Strategies.update("strategy6", function () {
      include(this, newModule);
    });

    expect(rbModAncestors(Strategies.aref("strategy6")!)).toContain(newModule);
  });

  it("should allow me to clear the strategies", () => {
    Strategies.add("foobar", null, function () {
      rbModDefineMethod(this, "authenticateBang", function () {
        return "foo";
      });
    });
    expect(Strategies.aref("foobar")).not.toBeNull();
    Strategies.clearBang();
    expect(Strategies.aref("foobar")).toBeNull();
  });
});
