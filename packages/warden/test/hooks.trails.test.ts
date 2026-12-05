import { describe, expect, it } from "vitest";
import { Hooks, type HooksHost } from "../lib/hooks.js";

function host(): HooksHost & typeof Hooks {
  return Object.assign({}, Hooks);
}

describe("Warden::Hooks", () => {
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
