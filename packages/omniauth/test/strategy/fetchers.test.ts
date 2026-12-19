import { describe, expect, it } from "vitest";
import { strategyClass } from "../helper.js";

type Self = { options: { get(k: string): unknown } };

describe("OmniAuth::Strategy fetchers", () => {
  const build = () => {
    const parentClass = strategyClass();
    parentClass.uid(() => "parent");

    const klass = class extends parentClass {} as unknown as typeof parentClass;
    klass.option("name", "fetched");
    klass.uid(function (this: object) {
      return `${(this as Self).options.get("name")}-uid`;
    });
    klass.info(function (this: object) {
      return { name: (this as Self).options.get("name") };
    });
    klass.credentials(function (this: object) {
      return { token: (this as Self).options.get("name") };
    });
    klass.extra(function (this: object) {
      return { raw: (this as Self).options.get("name") };
    });
    return klass;
  };

  it("uses the uid from the most specific class and runs it on the instance", async () => {
    const strategy = new (build())(null);
    expect(await strategy.uid()).toBe("fetched-uid");
  });

  it("runs the info, credentials, and extra blocks on the instance", async () => {
    const strategy = new (build())(null);
    expect([await strategy.info(), await strategy.credentials(), await strategy.extra()]).toEqual([
      { name: "fetched" },
      { token: "fetched" },
      { raw: "fetched" },
    ]);
  });

  it("builds the auth hash with the strategy name as the provider", async () => {
    const strategy = new (build())(null);
    expect((await strategy.authHash()).provider).toBe("fetched");
  });

  it("is not skipping info when the skip_info callable is falsy for the uid", async () => {
    const strategy = new (build())(null, { skipInfo: (uid: string) => uid === "other-uid" });
    expect(await strategy.isSkipInfo()).toBe(false);
  });
});
