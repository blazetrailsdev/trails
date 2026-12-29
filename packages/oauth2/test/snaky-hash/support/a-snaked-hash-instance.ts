import { toH } from "@blazetrails/ruby-compat/array";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, expect, it } from "vitest";
import { Mash } from "@blazetrails/hashie/mash.js";

const baseHash = () =>
  new Map<unknown, unknown>([
    ["varOne", 1],
    ["two", 2],
    [Symbol.for("three"), 3],
    [Symbol.for("varFour"), 4],
    ["fiveHumpHumps", 5],
    [
      Symbol.for("nested"),
      toH([
        ["NestedOne", "One"],
        [Symbol.for("two"), "two"],
        ["nested_three", "three"],
      ]),
    ],
    [
      "nestedTwo",
      toH([
        ["nested_two", 22],
        [Symbol.for("nestedThree"), 23],
      ]),
    ],
    [Symbol.for("nestedThree"), [toH([[Symbol.for("nestedFour"), 4]]), { nestedFour: 4 }]],
    ["spaced Key", "When would this happen?"],
    ["trailing spaces ", "better safe than sorry"],
    ["extra   spaces", "hopefully this never happens"],
    [4, "not symbolizable"],
  ]);

export function itBehavesLikeASnakyHashInstance(describedClass: typeof Mash): void {
  class Klass extends describedClass {}
  let subject: Mash;

  beforeEach(() => {
    subject = new Klass(baseHash());
  });

  it("is expected to be a kind of Hashie::Mash", () => {
    expect(subject).toBeInstanceOf(Mash);
  });

  it("creates a new rash where all the keys are underscored instead of camelcased", () => {
    expect(subject.var_one).toBe(1);
    expect(subject.two).toBe(2);
    expect(subject.three).toBe(3);
    expect(subject.var_four).toBe(4);
    expect(subject.five_hump_humps).toBe(5);
    expect(subject.nested).toBeInstanceOf(Klass);
    expect(subject.nested.nested_one).toBe("One");
    expect(subject.nested.two).toBe("two");
    expect(subject.nested.nested_three).toBe("three");
    expect(subject.nested_two).toBeInstanceOf(Klass);
    expect(subject.nested_two.nested_two).toBe(22);
    expect(subject.nested_two.nested_three).toBe(23);
    expect(subject.spaced_key).toBe("When would this happen?");
    expect(subject.trailing_spaces).toBe("better safe than sorry");
    expect(subject.extra_spaces).toBe("hopefully this never happens");
  });

  it("allows camelCased accessors", () => {
    Klass.disableWarnings("varOne");

    expect(subject.varOne).toBe(1);
    subject.varOne = "once";
    expect(subject.varOne).toBe("once");
    expect(subject.var_one).toBe("once");
  });

  it("allows camelCased accessors on nested hashes", () => {
    Klass.disableWarnings("nestedOne");

    expect(subject.nested.nestedOne).toBe("One");
    subject.nested.nestedOne = "once";
    expect(subject.nested.nested_one).toBe("once");
  });

  it("merges well with a Mash", () => {
    const merged = subject.merge(
      new Mash({ nested: { fourTimes: "a charm" }, nested3: { helloWorld: "hi" } }),
    );

    expect(merged.nested.four_times).toBe("a charm");
    expect(merged.nested.fourTimes).toBe("a charm");
    expect(merged.nested3).toBeInstanceOf(Klass);
    expect(merged.nested3.hello_world).toBe("hi");
    expect(merged.nested3.helloWorld).toBe("hi");
    expect(merged.get(Symbol.for("nested3")).get(Symbol.for("helloWorld"))).toBe("hi");
  });

  it("updates well with a Mash", () => {
    subject.update(new Mash({ nested: { fourTimes: "a charm" }, nested3: { helloWorld: "hi" } }));

    expect(subject.nested.four_times).toBe("a charm");
    expect(subject.nested.fourTimes).toBe("a charm");
    expect(subject.nested3).toBeInstanceOf(Klass);
    expect(subject.nested3.hello_world).toBe("hi");
    expect(subject.nested3.helloWorld).toBe("hi");
    expect(subject.get(Symbol.for("nested3")).get(Symbol.for("helloWorld"))).toBe("hi");
  });

  it("merges well with a Hash", () => {
    const merged = subject.merge({
      nested: { fourTimes: "work like a charm" },
      nested3: { helloWorld: "hi" },
    });

    expect(merged.nested.four_times).toBe("work like a charm");
    expect(merged.nested.fourTimes).toBe("work like a charm");
    expect(merged.nested3).toBeInstanceOf(Klass);
    expect(merged.nested3.hello_world).toBe("hi");
    expect(merged.nested3.helloWorld).toBe("hi");
    expect(merged.get(Symbol.for("nested3")).get(Symbol.for("helloWorld"))).toBe("hi");
  });

  it("handles assigning a new Hash and convert it to a rash", () => {
    subject.nested3 = { helloWorld: "hi" };

    expect(subject.nested3).toBeInstanceOf(Klass);
    expect(subject.nested3.hello_world).toBe("hi");
    expect(subject.nested3.helloWorld).toBe("hi");
    expect(subject.get(Symbol.for("nested3")).get(Symbol.for("helloWorld"))).toBe("hi");
  });

  it("converts an array of Hashes", () => {
    expect(subject.nested_three).toBeInstanceOf(Array);
    expect(subject.nested_three[0]).toBeInstanceOf(Klass);
    expect(subject.nested_three[0].nested_four).toBe(4);
    expect(subject.nested_three[1]).toBeInstanceOf(Klass);
    expect(subject.nested_three[1].nested_four).toBe(4);
  });

  it("allows initializing reader", () => {
    subject.nested3Bang.helloWorld = "hi";
    expect(subject.nested3.hello_world).toBe("hi");
  });

  it("does not transform non-Symbolizable keys", () => {
    expect(subject.get(4)).toBe("not symbolizable");
    expect(subject.get(Symbol.for("4"))).toBeNull();
    expect(subject.get("4")).toBeNull();
    expect(subject.isKey("4")).toBe(false);
    expect(subject.isKey(Symbol.for("4"))).toBe(false);
    expect(subject.isKey(4)).toBe(true);
  });
}
