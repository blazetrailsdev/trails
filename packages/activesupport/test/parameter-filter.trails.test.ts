import { describe, it, expect } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { ParameterFilter } from "../lib/parameter-filter.js";
import { HashWithIndifferentAccess } from "../lib/hash-with-indifferent-access.js";
import { withIndifferentAccess } from "../lib/core-ext/hash/indifferent-access.js";

describe("ParameterFilter (trails)", () => {
  it("filters a deep key only under its parent", () => {
    const f = new ParameterFilter(["credit_card.code"]);
    const result = f.filter({
      credit_card: { code: "xxxx", number: "1" },
      file: { code: "xxxx" },
    });
    expect((result.credit_card as Record<string, unknown>).code).toBe("[FILTERED]");
    expect((result.credit_card as Record<string, unknown>).number).toBe("1");
    expect((result.file as Record<string, unknown>).code).toBe("xxxx");
  });

  it("passes each key and value to a block filter", () => {
    const seen: string[] = [];
    const f = new ParameterFilter([
      (key: string, value: unknown) => {
        seen.push(key);
        return key === "secret" ? String(value).split("").reverse().join("") : undefined;
      },
    ]);
    const result = f.filter({ secret: "abc", other: "abc" });
    expect(result.secret).toBe("cba");
    expect(result.other).toBe("abc");
    expect(seen).toEqual(["secret", "other"]);
  });

  it("folds a case-insensitive pattern the flag expansion must rewrite into the one group Regexp", () => {
    for (const pattern of [/[xy]z/i, /\p{Lu}q/iu, /(?<tail>vw)/i, /[a-c]z/i]) {
      const precompiled = ParameterFilter.precompileFilters([/plain/, pattern]);
      expect(precompiled.length).toBe(1);
      expect(precompiled[0]).not.toBe(pattern);
    }

    const filter = new ParameterFilter(
      ParameterFilter.precompileFilters([/[xy]z/i, /(?<tail>vw)/i, /[a-c]q/i, "ccC"]),
    );
    expect(filter.filterParam("XZ", "v")).toBe("[FILTERED]");
    expect(filter.filterParam("VW", "v")).toBe("[FILTERED]");
    expect(filter.filterParam("BQ", "v")).toBe("[FILTERED]");
    expect(filter.filterParam("cCc", "v")).toBe("[FILTERED]");
    expect(filter.filterParam("zzz", "v")).toBe("v");
    expect(filter.filterParam("dq", "v")).toBe("v");

    const unicode = new ParameterFilter(ParameterFilter.precompileFilters([/\p{Lu}q/iu]));
    expect(unicode.filterParam("aQ", "v")).toBe("[FILTERED]");
    expect(unicode.filterParam("1q", "v")).toBe("v");
  });

  it("folds a deep case-insensitive pattern the flag expansion must rewrite into the one group Regexp", () => {
    const precompiled = ParameterFilter.precompileFilters([/a\.a/, /[xy]\.z/i]);
    expect(precompiled.length).toBe(1);
    const filter = new ParameterFilter(precompiled);
    expect(filter.filter({ X: { Z: "v" } }).X).toEqual({ Z: "[FILTERED]" });
    expect(filter.filter({ a: { a: "v" } }).a).toEqual({ a: "[FILTERED]" });
    expect(filter.filter({ a: { b: "v" } }).a).toEqual({ b: "v" });
  });
  it("recurses into nested plain objects", () => {
    const filter = new ParameterFilter(["secret"]);
    const result = filter.filter({ outer: { secret: "hidden", public: "visible" } });
    expect((result.outer as any).secret).toBe("[FILTERED]");
    expect((result.outer as any).public).toBe("visible");
  });

  it("recurses into arrays", () => {
    const filter = new ParameterFilter(["secret"]);
    const result = filter.filter({ items: [{ secret: "a" }, { secret: "b", x: 1 }] });
    expect((result.items as any[])[0].secret).toBe("[FILTERED]");
    expect((result.items as any[])[1].secret).toBe("[FILTERED]");
    expect((result.items as any[])[1].x).toBe(1);
  });

  it("preserves Date instances without corruption", () => {
    const filter = new ParameterFilter(["secret"]);
    const d = new Date("2024-01-15T10:00:00.000Z");
    expect(filter.filterParam("created_at", d)).toBe(d);
  });

  it("preserves non-plain class instances without corruption", () => {
    class Foo {
      constructor(public val: number) {}
    }
    const filter = new ParameterFilter(["secret"]);
    const obj = new Foo(42);
    expect(filter.filterParam("foo", obj)).toBe(obj);
  });

  it("takes a Symbol filter by its name", () => {
    const filter = new ParameterFilter([Symbol.for("secret")] as never);
    expect(filter.filter({ secret: "hidden", name: "alice" })).toEqual({
      secret: "[FILTERED]",
      name: "alice",
    });
  });

  it("filters inside a ruby-compat Hash and keeps its keys", () => {
    const secret = Symbol.for("secret");
    const params = new Hash().set(secret, "x").set("a", 1);
    const filter = new ParameterFilter(["secret"]);
    expect(filter.filter({ u: params }).u).toEqual(
      new Hash().set(secret, "[FILTERED]").set("a", 1),
    );
    expect(filter.filter(params as never)).toEqual(
      new Hash().set(secret, "[FILTERED]").set("a", 1),
    );
    expect(new ParameterFilter().filter(params as never)).toEqual(params);
    expect(params.get(secret)).toBe("x");
    const deep = new ParameterFilter(["user.secret"]);
    expect(
      deep.filter(new Hash().set(Symbol.for("user"), new Hash().set(secret, "x")) as never),
    ).toEqual(new Hash().set(Symbol.for("user"), new Hash().set(secret, "[FILTERED]")));
  });

  it("filters null-prototype objects", () => {
    const filter = new ParameterFilter(["secret"]);
    const params = Object.assign(Object.create(null), { secret: "hidden", name: "alice" });
    const result = filter.filter(params as Record<string, unknown>);
    expect(result.secret).toBe("[FILTERED]");
    expect(result.name).toBe("alice");
  });

  it("filters a nested HashWithIndifferentAccess in place", () => {
    const filter = new ParameterFilter(["secret"]);
    const params = withIndifferentAccess({ outer: withIndifferentAccess({ secret: "hidden" }) });
    const result = filter.filter(params as unknown as Record<string, unknown>);
    expect((result as unknown as HashWithIndifferentAccess<any>).get("outer").get("secret")).toBe(
      "[FILTERED]",
    );
  });
});
