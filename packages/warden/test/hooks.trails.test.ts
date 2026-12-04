import { describe, expect, it } from "vitest";
import { Hooks, type HooksHost } from "../lib/hooks.js";

function host(): HooksHost & typeof Hooks {
  return Object.assign({}, Hooks);
}

describe("Warden::Hooks", () => {
  it("runs a callback whose scope condition matches", () => {
    const h = host();
    const seen: unknown[] = [];
    h.afterSetUser({ scope: "admin" }, (...args: never[]) => seen.push(args));
    h._runCallbacks("afterSetUser", "user", "auth", { scope: "user", event: "fetch" });
    h._runCallbacks("afterSetUser", "user", "auth", { scope: "admin", event: "fetch" });
    expect(seen).toEqual([["user", "auth", { scope: "admin", event: "fetch" }]]);
  });

  it("turns except into the remaining events", () => {
    const h = host();
    h.afterSetUser({ except: "fetch" }, () => null);
    expect(h._afterSetUser()[0][1]).toEqual({ event: ["setUser", "authentication"] });
  });

  it("prepends a filter", () => {
    const h = host();
    const first = () => 1;
    const second = () => 2;
    h.onRequest(first);
    h.prependOnRequest(second);
    expect(h._onRequest().map(([cb]) => cb)).toEqual([second, first]);
  });

  it("keeps a separate list per host", () => {
    const parent = host();
    parent.beforeLogout(() => null);
    const child = Object.create(parent) as typeof parent;
    expect(child._beforeLogout()).toEqual([]);
  });
});

describe("Warden::Hooks without a block", () => {
  it("raises NameError for the undefined BlockNotGiven", () => {
    const h = Object.assign({}, Hooks) as HooksHost & typeof Hooks;
    expect(() => h.beforeFailure({})).toThrow(/uninitialized constant .*BlockNotGiven/);
  });
});
