import { Cookie, Pool, SessionId } from "@blazetrails/rack-session";
import type { RackResponse } from "@blazetrails/rack";
import { describe, expectTypeOf, it } from "vitest";

describe("sessions", () => {
  it("wrap an app", () => {
    const app = async (): Promise<RackResponse> => [200, {}, []];
    const cookie = new Cookie(app, { key: "rack.session", secret: "a".repeat(64) });
    expectTypeOf(cookie.call({})).toEqualTypeOf<Promise<RackResponse>>();
    expectTypeOf(new Pool(app, { expireAfter: 2592000 }).call({})).toEqualTypeOf<
      Promise<RackResponse>
    >();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Symbol into Integer
    new Cookie(app, "secret");
  });

  it("hide their id behind a digest", () => {
    const id = new SessionId("secret");
    expectTypeOf(id.publicId).toEqualTypeOf<string>();
    expectTypeOf(id.privateId).toEqualTypeOf<string>();
  });
});
