import type { RackEnv } from "@blazetrails/rack";
import { Request } from "@blazetrails/rack";
import { SecureRandom } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";

import type { PersistedRequest } from "../lib/index.js";
import { ID } from "../lib/index.js";

const request = (env: Record<string, unknown> = {}): PersistedRequest => new Request(env);

describe("Rack::Session::Abstract::ID", () => {
  it("use securerandom", async () => {
    expect(ID.DEFAULT_OPTIONS["secureRandom"]).toBe(SecureRandom);

    const id = new ID(undefined);
    expect(id.sidSecure).toBe(SecureRandom);
  });

  it("allow to use another securerandom provider", async () => {
    const secureRandom = class {
      hex(..._args: unknown[]): string {
        return "fake_hex";
      }
    };
    const id = new ID(undefined, { secureRandom: new secureRandom() });
    expect(id["generateSid"]()).toBe("fake_hex");
  });

  // PERMANENT-SKIP: docs/porting/class-model.md, "`inherited` is deferred to own-property memo guards (`ModelSchema.inherited`)" — `ID.inherited` warns when `Class.new(@id)` is evaluated, and JS runs nothing when a class is defined.
  it.skip("should warn when subclassing", () => {});

  it("#find_session should find session in request", async () => {
    const id = new ID(undefined);
    (id as unknown as { getSession: unknown }).getSession = (env: RackEnv) => [
      env["rack.session"],
      id["generateSid"](),
    ];
    const req = request({ "rack.session": {} });
    const [session, sid] = await id["findSession"](req, null);
    expect(session).toEqual({});
    expect(sid).toMatch(/^[0-9a-fA-F]+$/);
  });

  it("#write_session should write session to request", async () => {
    const id = new ID(undefined);
    (id as unknown as { setSession: unknown }).setSession = (
      env: RackEnv,
      sid: unknown,
      session: unknown,
      options: unknown,
    ) => [env, sid, session, options];
    const req = new Request({});
    expect(
      await id["writeSession"](req as unknown as PersistedRequest, 1, 2 as never, 3 as never),
    ).toEqual([{}, 1, 2, 3]);
  });

  it("#delete_session should remove session from request", async () => {
    const id = new ID(undefined);
    (id as unknown as { destroySession: unknown }).destroySession = (
      env: RackEnv,
      sid: unknown,
      options: unknown,
    ) => [env, sid, options];
    const req = new Request({});
    expect(await id["deleteSession"](req as unknown as PersistedRequest, 1, 2 as never)).toEqual([
      {},
      1,
      2,
    ]);
  });
});
