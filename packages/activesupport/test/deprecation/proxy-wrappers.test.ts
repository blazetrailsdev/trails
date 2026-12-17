import { beforeEach, describe, expect, it } from "vitest";
import { Deprecation } from "../../lib/deprecation.js";
import {
  DeprecatedConstantProxy,
  DeprecatedInstanceVariableProxy,
  DeprecatedObjectProxy,
} from "../../lib/deprecation/proxy-wrappers.js";
import { extend, include, prepend } from "@blazetrails/ruby-compat/include";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { assertPredicate } from "../../lib/testing/assertions.js";
import { assertDeprecated, assertNotDeprecated } from "../../lib/testing/deprecation.js";

describe("ProxyWrappersTest", () => {
  const Waffles = false;
  const NewWaffles = "hamburgers";

  const WaffleModule = {
    isWaffle(): boolean {
      return true;
    },
  };
  constSet(TopLevel, "WaffleModule", WaffleModule);

  let deprecator: Deprecation;

  beforeEach(() => {
    deprecator = new Deprecation();
  });

  // PERMANENT-SKIP: a JS constructor cannot answer nil (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deprecated object proxy doesnt wrap falsy objects", () => {
    // @ts-expect-error -- Ruby passes no deprecator
    const proxy = new DeprecatedObjectProxy(null, "message");
    expect(proxy).toBeFalsy();
  });

  // PERMANENT-SKIP: a JS constructor cannot answer nil (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deprecated instance variable proxy doesnt wrap falsy objects", () => {
    const proxy = new DeprecatedInstanceVariableProxy(null, "waffles");
    expect(proxy).toBeFalsy();
  });

  // PERMANENT-SKIP: a JS constructor cannot answer nil (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deprecated constant proxy doesnt wrap falsy objects", () => {
    // @ts-expect-error -- Ruby passes no deprecator
    const proxy = new DeprecatedConstantProxy(Waffles, NewWaffles);
    expect(proxy).toBeFalsy();
  });

  it("including proxy module", async () => {
    const proxy = new DeprecatedConstantProxy("OldWaffleModule", "WaffleModule", deprecator);
    const klass = class {};
    await assertDeprecated("OldWaffleModule", deprecator, () => {
      include(klass, proxy);
    });
    assertPredicate(new klass() as unknown as typeof WaffleModule, (o) => o.isWaffle());
  });

  it("prepending proxy module", async () => {
    const proxy = new DeprecatedConstantProxy("OldWaffleModule", "WaffleModule", deprecator);
    const klass = class {
      isWaffle(): boolean {
        return false;
      }
    };
    await assertDeprecated("OldWaffleModule", deprecator, () => {
      prepend(klass, proxy);
    });
    assertPredicate(new klass(), (o) => o.isWaffle());
  });

  it("proxy delegates respond_to? and hash to target without warning", async () => {
    const proxy = new DeprecatedConstantProxy("OldWaffleModule", "WaffleModule", deprecator) as {
      isRespondTo(method: string): boolean;
      hash(): unknown;
    };
    await assertNotDeprecated(deprecator, () => {
      expect(proxy.isRespondTo("isWaffle")).toBe(true);
      expect(proxy.isRespondTo("isPancake")).toBe(false);
      proxy.hash();
    });
  });

  it("extending proxy module", async () => {
    const proxy = new DeprecatedConstantProxy("OldWaffleModule", "WaffleModule", deprecator);
    const obj = {};
    await assertDeprecated("OldWaffleModule", deprecator, () => {
      extend(obj, proxy as never);
    });
    assertPredicate(obj as typeof WaffleModule, (o) => o.isWaffle());
  });
});
