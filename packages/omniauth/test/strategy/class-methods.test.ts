import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { strategyClass } from "../helper.js";

describe("OmniAuth::Strategy class methods", () => {
  describe("configure", () => {
    it("leaves the default options alone when given neither options nor a block", () => {
      const klass = strategyClass();
      klass.configure();
      expect(Object.fromEntries(klass.defaultOptions().toHash())).toEqual({
        setup: false,
        skipInfo: false,
        originParam: "origin",
      });
    });
  });

  describe("default_dispatch?", () => {
    it("looks the dispatch methods up once per class", () => {
      const klass = strategyClass();
      expect(klass.isDefaultDispatch()).toBe(true);
      expect(Object.hasOwn(klass, "_defaultDispatch")).toBe(true);
      expect(klass.isDefaultDispatch()).toBe(true);
    });

    it("remembers a false answer too", () => {
      const base = strategyClass();
      class Overriding extends base {
        callBang(env: Record<string, unknown>): Promise<unknown> {
          return rbCallSuper(this, Overriding.prototype.callBang, env) as Promise<unknown>;
        }
      }
      const overriding = Overriding as unknown as typeof base;
      expect(overriding.isDefaultDispatch()).toBe(false);
      expect(overriding.isDefaultDispatch()).toBe(false);
    });
  });

  describe("args", () => {
    it("returns nil when setting args", () => {
      expect(strategyClass().args(["abc"])).toBeUndefined();
    });

    it("keeps an Array subclass as the list of args", () => {
      const klass = strategyClass();
      klass.args(class extends Array {}.from(["abc", "def"]));
      expect([...klass.args()!]).toEqual(["abc", "def"]);
    });
  });

  describe("fetcher stacks", () => {
    for (const fetcher of ["uid", "info", "credentials", "extra"] as const) {
      it(`runs the ${fetcher} blocks with the strategy instance as self`, async () => {
        const klass = strategyClass();
        klass[fetcher](function (this: object) {
          return (this as { options: { get(k: string): unknown } }).options.get("name");
        });
        expect(await klass[`${fetcher}Stack`](new klass(null, { name: "mine" }))).toEqual(["mine"]);
      });
    }
  });
});
