import { Session } from "@blazetrails/rack-test";
import type { MockResponse, Request } from "@blazetrails/rack";
import { describe, expectTypeOf, it } from "vitest";

describe("Session", () => {
  const session = new Session(() => [200, {}, []]);

  it("makes requests, and keeps the last", () => {
    expectTypeOf(session.get("/", { q: "1" })).toEqualTypeOf<Promise<MockResponse>>();
    expectTypeOf(session.lastResponse()).toEqualTypeOf<MockResponse>();
    expectTypeOf(session.lastRequest()).toEqualTypeOf<Request>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'start_with?' for an Integer
    session.get(1);
  });
});
