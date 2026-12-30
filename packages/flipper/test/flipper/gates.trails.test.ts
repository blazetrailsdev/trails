import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { describe, expect, it, vi } from "vitest";
import { Flipper } from "../../lib/flipper.js";
import { captureOutput } from "../support/spec-helpers.js";

const { FeatureCheckContext, Gates, GateValues, Types } = Flipper;

type Values = ConstructorParameters<typeof GateValues>[0];
type Feature = ConstructorParameters<typeof FeatureCheckContext>[0]["feature"];

const actor = (id: string, properties = {}) => new Types.Actor(new Flipper.Actor(id, properties));

const context = (
  values: Values,
  actors: InstanceType<typeof Types.Actor>[] | null,
  { featureName = "search", feature = null as Feature } = {},
) => new FeatureCheckContext({ featureName, values: new GateValues(values), actors, feature });

const featureWith = (group: (name: string) => InstanceType<typeof Types.Group>): Feature => ({
  groupResolver: { group },
  featureResolver: { isEnabled: async () => true },
  instanceKey: null,
});

describe("Gate", () => {
  it("raises for what a subclass has to implement, and is closed", () => {
    const gate = new Flipper.Gate();
    for (const subject of [
      () => gate.name,
      () => gate.key,
      () => gate.dataType,
      () => gate.isEnabled(1),
    ]) {
      expect(subject).toThrow(new RuntimeError("Not implemented"));
    }
    expect(gate.isOpen(context({}, null))).toBe(false);
    expect(gate.isProtects(1)).toBe(false);
    expect(gate.wrap(1)).toBe(1);
  });

  it("inspects with the class name and Symbols", () => {
    expect(new Gates.PercentageOfActors().inspect()).toMatch(
      /^#<Flipper::Gates::PercentageOfActors:\d+ name=:percentage_of_actors, key=:percentage_of_actors, data_type=:integer>$/,
    );
  });
});

describe("GateValues", () => {
  it("compares by class and by every value", () => {
    const values = { actors: ["1"], groups: ["a"], expression: { Now: [] }, boolean: "true" };
    expect(new GateValues(values).eql(new GateValues({ ...values, actors: new Set("1") }))).toBe(
      true,
    );
    for (const other of [
      { boolean: null },
      { actors: ["2"] },
      { groups: ["b"] },
      { expression: { Now: [1] } },
      { percentage_of_actors: 1 },
      { percentage_of_time: "1" },
    ]) {
      expect(new GateValues(values).eql(new GateValues({ ...values, ...other }))).toBe(false);
    }
    expect(new GateValues({}).equals(null)).toBe(false);
  });
});

describe("FeatureCheckContext", () => {
  it("names every missing keyword", () => {
    expect(() => new FeatureCheckContext({ actors: null } as never)).toThrow(
      new ArgumentError("missing keywords: :featureName, :values"),
    );
  });

  it("resolves through its feature, and through Flipper without one", () => {
    const feature = featureWith((name) => new Types.Group(name))!;
    const subject = context({}, null, { feature });
    expect(subject.groupResolver).toBe(feature.groupResolver);
    expect(subject.featureResolver).toBe(feature.featureResolver);
    expect(context({}, null).groupResolver).toBe(Flipper);
    expect(context({}, null).featureResolver).toBe(Flipper);
    expect(context({}, null).instanceKey).toBeNull();
    expect([context({}, null).isActors(), context({}, []).isActors()]).toEqual([false, false]);
  });
});

describe("Gates::Group", () => {
  it("awaits a block for each actor in order and stops at the first match", async () => {
    const calls: string[] = [];
    const feature = featureWith(
      (name) =>
        new Types.Group(name, async (subject) => {
          await Promise.resolve();
          calls.push(`${name}:${subject.value}`);
          return name === "admins" && subject.value === "2";
        }),
    );
    const actors = [actor("1"), actor("2"), actor("3")];
    const gate = new Gates.Group();
    const groups = ["staff", "admins", "others"];
    expect(await gate.isOpen(context({ groups }, actors, { feature }))).toBe(true);
    expect(calls).toEqual(["staff:1", "staff:2", "staff:3", "admins:1", "admins:2"]);
    expect(await gate.isOpen(context({ groups: ["staff"] }, actors, { feature }))).toBe(false);
    expect(await gate.isOpen(context({ groups }, null, { feature }))).toBe(false);
  });

  it("reads a block's answer with Ruby truthiness", async () => {
    const answer = (value: unknown) =>
      new Gates.Group().isOpen(
        context({ groups: ["a"] }, [actor("1")], {
          feature: featureWith((name) => new Types.Group(name, () => value)),
        }),
      );
    expect(await Promise.all([0, "", null, undefined, false].map(answer))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it("protects a Symbol and not a String", () => {
    const gate = new Gates.Group();
    expect(gate.isProtects(new Types.Group("admins"))).toBe(true);
    expect(gate.isProtects(":admins")).toBe(true);
    expect(gate.isProtects("admins")).toBe(false);
  });

  it("wraps a Symbol by its name", () => {
    const wrap = vi.spyOn(Types.Group, "wrap").mockReturnValue(null);
    try {
      new Gates.Group().wrap(":admins");
      expect(wrap).toHaveBeenCalledWith("admins");
    } finally {
      wrap.mockRestore();
    }
  });
});

describe("Gates::Expression", () => {
  const gate = new Gates.Expression();

  it("checks actors in order and stops at the first match", async () => {
    const read: string[] = [];
    const reading = (id: string) =>
      new Types.Actor({
        flipperId: id,
        flipperProperties() {
          read.push(id);
          return { plan: id };
        },
      });
    const expression = { Equal: [{ Property: ["plan"] }, "2"] };
    expect(
      await gate.isOpen(context({ expression }, [reading("1"), reading("2"), reading("3")])),
    ).toBe(true);
    expect(read).toEqual(["1", "2"]);
    expect(await gate.isOpen(context({ expression }, []))).toBe(false);
    expect(await gate.isOpen(context({ expression: {} }, null))).toBe(false);
    expect(await gate.isOpen(context({}, null))).toBe(false);
  });

  it("does not change the actor's own properties, and lets flipper_id win", async () => {
    const properties = { flipper_id: "other" };
    const expression = { Equal: [{ Property: ["flipper_id"] }, "User;1"] };
    expect(await gate.isOpen(context({ expression }, [actor("User;1", properties)]))).toBe(true);
    expect(properties).toEqual({ flipper_id: "other" });
  });

  it("closes for an unknown function, and raises what a function raises", async () => {
    const unknown = { Any: [{ Unreleased: [1] }] };
    expect(await gate.isOpen(context({ expression: unknown }, null))).toBe(false);
    const arity = { Equal: [1] };
    await expect(gate.isOpen(context({ expression: arity }, null))).rejects.toThrow(ArgumentError);
  });

  it("reads properties an actor answers as a Map with Symbol keys", async () => {
    const properties = new Map([[Symbol.for("plan"), "pro"]]);
    const expression = { Equal: [{ Property: ["plan"] }, "pro"] };
    const subject = new Types.Actor({ flipperId: "1", flipperProperties: properties });
    expect(await gate.isOpen(context({ expression }, [subject]))).toBe(true);
  });

  it("converts every property key with to_s", async () => {
    const properties = new Map<unknown, unknown>([
      [null, "nil"],
      [1, "one"],
      ["plan", "basic"],
      [Symbol.for("plan"), "pro"],
    ]);
    const subject = new Types.Actor({ flipperId: "1", flipperProperties: properties });
    for (const [key, value] of [
      ["", "nil"],
      ["1", "one"],
      ["plan", "pro"],
    ]) {
      const expression = { Equal: [{ Property: [key] }, value] };
      expect(await gate.isOpen(context({ expression }, [subject]))).toBe(true);
    }
    expect(properties.size).toBe(4);
  });

  it("warns when an actor has no properties", async () => {
    const expression = { Equal: [{ Property: ["flipper_id"] }, "1"] };
    const bare = new Types.Actor({ flipperId: "1" });
    let open: boolean | undefined;
    const output = await captureOutput(async () => {
      open = await gate.isOpen(context({ expression }, [bare]));
    });
    expect(open).toBe(true);
    expect(output).toContain("does not respond to `flipper_properties` but should.\n");
  });

  it("protects and wraps an expression and a Hash", () => {
    const expression = Flipper.Expression.build({ Now: [] });
    expect(gate.wrap(expression)).toBe(expression);
    expect(gate.wrap({ Now: [] })).toEqualRuby(expression);
    const things = [expression, { Now: [] }, new Map(), "Now", [], null, actor("1")];
    expect(things.map((thing) => gate.isProtects(thing))).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect([null, {}, { Now: [] }].map((value) => gate.isEnabled(value))).toEqual([
      false,
      false,
      true,
    ]);
  });
});

describe("Gates::PercentageOfActors", () => {
  it.each([
    ["search", ["User;1"], 97600],
    ["search", ["User;2"], 72922],
    ["café", ["Üser;日本"], 78427],
    ["search", ["b", "a", "B"], 887],
    ["search", ["\u{1F600}", "\uFF5E"], 55998],
  ] as [string, string[], number][])(
    "puts %s for %j in the bucket the gem does",
    (featureName, ids, bucket) => {
      const open = (percentage_of_actors: number) =>
        new Gates.PercentageOfActors().isOpen(
          context(
            { percentage_of_actors },
            ids.map((id) => actor(id)),
            { featureName },
          ),
        );
      expect([open(bucket / 1000), open((bucket + 1) / 1000)]).toEqual([false, true]);
      expect([open(0), open(100)]).toEqual([false, true]);
    },
  );

  it("opens for the rows the gem opens for, as the expression does", async () => {
    const fixture = File.join(import.meta.dirname, "../fixtures/percentage-of-actors.jsonl");
    let count = 0;
    for (const line of (await File.read(fixture)).trim().split("\n")) {
      const [featureName, ids, rows] = JSON.parse(line) as [string, string[], unknown[][]];
      const actors = ids.map((id) => actor(id));
      for (const row of rows) {
        const [percentage] = row;
        const expression = { PercentageOfActors: [{ Property: ["flipper_id"] }, percentage] };
        const open = [
          new Gates.PercentageOfActors().isOpen(
            context({ percentage_of_actors: percentage }, actors, { featureName }),
          ),
          await new Gates.Expression().isOpen(context({ expression }, actors, { featureName })),
        ];
        expect([featureName, ids, percentage, ...open]).toEqual([featureName, ids, ...row]);
        count++;
      }
    }
    expect(count).toBeGreaterThanOrEqual(1_000);
  });
});
