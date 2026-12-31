import { Callbacks, HostMeta } from "@blazetrails/rack-contrib";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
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

describe("Callbacks", () => {
  class Tagger {
    constructor(
      readonly tag: string,
      readonly block?: (tag: string) => string,
    ) {}

    call(env: RackEnv): RackEnv {
      return env;
    }
  }

  class Finisher {
    call(response: RackResponse): RackResponse {
      return response;
    }
  }

  it("types what each callback is built and called with", () => {
    new Callbacks((callbacks) => {
      callbacks.before(Tagger, "a", (tag) => {
        expectTypeOf(tag).toEqualTypeOf<string>();
        return tag;
      });
      callbacks.before(Tagger, "a", (tag: string) => tag);
      callbacks.after(Finisher);
      // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
      callbacks.before(Tagger);
      // @ts-expect-error an after callback is given the response, not the env
      callbacks.after(Tagger, "a");
    });
  });
});
