import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { DeferProp } from "../../lib/index.js";
import { resolve } from "../../lib/live-broadcast.js";
import { mimicController } from "../support/shared-examples.js";

describe("a Hash with Symbol keys in a prop", () => {
  const value = new Hash().set(Symbol.for("title"), "Hi");

  it("keeps its names when the prop is cached", async () => {
    const prop = new DeferProp(() => null);
    expect(await prop.resolveForCache(value, mimicController())).toEqual({ title: "Hi" });
  });

  it("keeps its names when it is broadcast", async () => {
    expect(await resolve(value)).toEqual({ title: "Hi" });
  });
});
