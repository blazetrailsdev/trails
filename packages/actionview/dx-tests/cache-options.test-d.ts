import type { cache, cacheIf, cacheUnless } from "@blazetrails/actionview";
import { describe, it } from "vitest";

declare const view: {
  cache: OmitThisParameter<typeof cache>;
  cacheIf: OmitThisParameter<typeof cacheIf>;
  cacheUnless: OmitThisParameter<typeof cacheUnless>;
};
declare const untyped: Record<string, unknown>;

describe("the options of a cache helper", () => {
  it("takes the keys a store reads, skipDigest, and a store's own", () => {
    view.cache("post", { expiresIn: 60, skipDigest: true }, () => "text");
    view.cache("post", { myStoreKey: 1 }, () => "text");
    view.cacheIf(true, "post", { expiresIn: 60, skipDigest: true }, () => "text");
    view.cacheUnless(true, "post", { expiresIn: 60, skipDigest: true }, () => "text");
  });

  it("rejects a wrong value for a key a store reads", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'from_now' for a String
    view.cache("post", { expiresIn: "soon" }, () => "text");
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'from_now' for a String
    view.cacheIf(true, "post", { expiresIn: "soon" }, () => "text");
  });

  it("accepts a variable whose keys are not known", () => {
    view.cache("post", untyped, () => "text");
  });
});
