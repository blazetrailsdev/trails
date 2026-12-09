import { describe, expect, it } from "vitest";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { Manager, Strategies } from "@blazetrails/warden";

describe("model modules load their warden hooks and strategies", () => {
  it("registers the timeoutable after_set_user hook when timeoutable loads", async () => {
    await import("../../lib/models/timeoutable.js");
    const calls: string[] = [];
    const session: Record<string, unknown> = { last_request_at: 1 };
    const warden = {
      request: () => ({ env: {}, session: { keys: () => [], delete: () => null } }),
      isAuthenticated: async () => true,
      session: async () => session,
      logout: async () => void calls.push("logout"),
      clearStrategiesCacheBang: () => void calls.push("clearStrategiesCache"),
      lockBang: () => void calls.push("lock"),
    };
    const record = { isTimedout: (lastAccess: unknown) => lastAccess != null };

    const thrown = await kernelCatch("warden", async () => {
      await Manager._runCallbacks("afterSetUser", record, warden, { scope: "user" });
      return null;
    });

    expect(thrown).toMatchObject({ scope: "user", message: ":timeout" });
    expect(calls).toEqual(["logout", "clearStrategiesCache", "lock"]);
  });

  it("registers the database_authenticatable strategy when the model module loads", async () => {
    await import("../../lib/models/database-authenticatable.js");
    const { Devise } = await import("../../lib/index.js");
    expect(Strategies.get("databaseAuthenticatable")).toBe(
      Devise.Strategies.DatabaseAuthenticatable,
    );
  });

  it("registers the rememberable strategy and the logout hook when rememberable loads", async () => {
    await import("../../lib/models/rememberable.js");
    const { Devise } = await import("../../lib/index.js");
    expect(Strategies.get("rememberable")).toBe(Devise.Strategies.Rememberable);
    expect(Manager._beforeLogout().length).toBeGreaterThan(0);
  });
});
