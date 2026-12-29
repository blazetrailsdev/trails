import { HostMeta } from "@blazetrails/rack-contrib";
import type { RackResponse } from "@blazetrails/rack";
import { describe, expectTypeOf, it } from "vitest";

describe("HostMeta", () => {
  it("links from its block", () => {
    const app = async (): Promise<RackResponse> => [200, {}, []];
    const middleware = new HostMeta(app, (hostMeta) => {
      hostMeta.link({ uri: "/robots.txt", rel: "robots" });
      // @ts-expect-error Ruby raises TypeError: no implicit conversion of Symbol into Integer
      hostMeta.link("/robots.txt");
    });
    expectTypeOf(middleware.call({})).toEqualTypeOf<Promise<RackResponse>>();
  });
});
