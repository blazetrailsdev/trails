import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { describe, expect, it } from "vitest";
import { Manager, Proxy, Strategies, type StrategiesBase } from "../lib/index.js";
import { envWithParams } from "./helpers/request-helper.js";

describe("Warden::Proxy", () => {
  it("authenticate! throws :warden with its options to an enclosing catch", async () => {
    Strategies.clearBang();
    const env = envWithParams();
    env["rack.session"] = {};
    const proxy = new Proxy(env, new Manager(null, { defaultStrategies: [] }));
    env["warden"] = proxy;

    const thrown = await kernelCatch("warden", () => proxy.authenticateBang({ scope: "admin" }));

    expect(thrown).toEqual({ scope: "admin" });
    expect(await proxy.isAuthenticated("admin")).toBe(false);
  });

  it("authenticates through a strategy whose authenticate! awaits before success!", async () => {
    Strategies.clearBang();
    Strategies.add("deferred", null, function () {
      rbModDefineMethod(this, "authenticateBang", async function (this: StrategiesBase) {
        const user = await Promise.resolve("fred");
        this.successBang(user);
      });
    });
    const env = envWithParams();
    env["rack.session"] = {};
    const proxy = new Proxy(env, new Manager(null, { defaultStrategies: ["deferred"] }));
    env["warden"] = proxy;

    try {
      expect(await proxy.authenticate()).toBe("fred");
      expect(await proxy.user()).toBe("fred");
    } finally {
      Strategies.clearBang();
    }
  });

  it("skips a strategy whose valid? resolves to false", async () => {
    Strategies.clearBang();
    const ran: string[] = [];
    for (const [name, valid] of [
      ["refused", false],
      ["accepted", true],
    ] as const) {
      Strategies.add(name, null, function () {
        rbModDefineMethod(this, "isValid", async function () {
          return await Promise.resolve(valid);
        });
        rbModDefineMethod(this, "authenticateBang", function (this: StrategiesBase) {
          ran.push(name);
          this.successBang(name);
        });
      });
    }
    const env = envWithParams();
    env["rack.session"] = {};
    const proxy = new Proxy(env, new Manager(null, { defaultStrategies: ["refused", "accepted"] }));
    env["warden"] = proxy;

    try {
      expect(await proxy.authenticate()).toBe("accepted");
      expect(ran).toEqual(["accepted"]);
    } finally {
      Strategies.clearBang();
    }
  });
});
