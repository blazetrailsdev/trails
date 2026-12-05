import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { describe, expect, it } from "vitest";
import { Manager, Proxy, Strategies } from "../lib/index.js";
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
});
