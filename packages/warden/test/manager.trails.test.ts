import { describe, expect, it } from "vitest";
import { setupRack } from "./helpers/request-helper.js";
import { Strategies } from "../lib/index.js";
import { envWithParams } from "./helpers/request-helper.js";
import type { Proxy } from "../lib/proxy.js";

describe("Warden::Manager", () => {
  it("routes a :warden throw from an async app to the failure app", async () => {
    Strategies.clearBang();
    const app = async (env: Record<string, unknown>) => {
      await Promise.resolve();
      return (env["warden"] as Proxy).authenticateBang();
    };
    const env = envWithParams();
    const result = (await setupRack(app, { defaultStrategies: [] }).call(env)) as unknown[];

    expect(result[0]).toBe(401);
    expect(result[2]).toEqual(["You Fail!"]);
    expect(env["PATH_INFO"]).toBe("/unauthenticated");
  });
});
