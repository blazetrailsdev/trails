import { BaseError, CannotConnectError, type Redis } from "@blazetrails/redis";
import { expect, it } from "vitest";
import type { Generic } from "../helper.js";

export function Authentication(t: Generic<Redis>): void {
  it("auth with password", async () => {
    await t.redisMock({ auth: () => "+OK" }, async (r: Redis) => {
      expect(await r.auth("mysecret")).toBe("OK");
    });

    await t.redisMock({ auth: () => "-ERR some error" }, async (r: Redis) => {
      await expect(r.auth("mysecret")).rejects.toThrow(BaseError);
    });
  });

  it("auth for acl", () =>
    t.targetVersion("6.0.0", () =>
      t.withAcl(async (username, password) => {
        await expect(t.redis.auth(username, "wrongpassword")).rejects.toThrow(CannotConnectError);
        expect(await t.redis.auth(username, password)).toBe("OK");
        expect(await t.redis.ping()).toBe("PONG");
        await expect(t.redis.echo("foo")).rejects.toThrow(BaseError);
      }),
    ));
}
