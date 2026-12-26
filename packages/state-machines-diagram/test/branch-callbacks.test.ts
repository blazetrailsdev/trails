/* eslint-disable @typescript-eslint/no-explicit-any */
import "./test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import { camelized } from "@blazetrails/ruby-compat/object";
import type { Machine } from "@blazetrails/state-machines";
import { Builder, Introspection } from "@blazetrails/state-machines-diagram";
import type { TransitionMetadata } from "@blazetrails/state-machines-diagram";
import type { CallbackStep } from "@blazetrails/state-machines-diagram/diagram/introspection";
import { Phoenix } from "./models/phoenix.js";

describe("BranchCallbacksTest", () => {
  let machine: Machine;

  beforeEach(() => {
    machine = (Phoenix as any).stateMachines.get("flame");
  });

  async function fired(
    state: string,
    event: string,
    attributes: Partial<Pick<Phoenix, "ritual" | "feathers">> = {},
  ): Promise<string[]> {
    const phoenix = new Phoenix();
    phoenix.flame = state;
    Object.assign(phoenix, attributes);
    await phoenix[camelized(event)]();
    return phoenix.log;
  }

  function asLog(sequence: CallbackStep[], { ritual = true } = {}): string[] {
    return sequence
      .filter((it) => ritual || !Introspection.isConditional(it.conditions))
      .map((it) => (it.phase ? `${it.label} ${it.phase}` : it.label));
  }

  function sequence(from: string, to: string, event: string): Promise<CallbackStep[]> {
    const [, , branch] = Introspection.eventTransitions(machine, machine.events.get(event)!).find(
      ([source, target]) => source === from && target === to,
    )!;
    return Introspection.callbackSequence(machine, from, to, event, { branch });
  }

  async function metadata(): Promise<TransitionMetadata[]> {
    const builder = new Builder(machine);
    await builder.build();
    return builder.transitionMetadata!;
  }

  async function transition(event: string, from: string, to: string): Promise<TransitionMetadata> {
    return (await metadata()).find((it) => it.event === event && it.from === from && it.to === to)!;
  }

  it("branch callbacks run closest to the state change", async () => {
    expect(await fired("ember", "ignite")).toEqual([
      "stoke",
      "channel enter",
      "chant",
      "gatherHeat",
      "shield enter",
      "shield exit",
      "channel exit",
      "roar",
      "scatterSparks",
    ]);
    expect(asLog(await sequence("ember", "blaze", "ignite"))).toEqual(
      await fired("ember", "ignite"),
    );
  });

  it("a conditional machine callback keeps its place and conditions", async () => {
    const steps = await sequence("ember", "blaze", "ignite");

    expect(steps.find((it) => it.label === "chant")!.conditions).toEqual({
      if: ["isRitual"],
      unless: [],
    });
    expect(
      steps
        .filter((it) => ["gatherHeat", "shield", "roar"].includes(it.label))
        .some((it) => Introspection.isConditional(it.conditions)),
    ).toBe(false);
    expect(asLog(steps, { ritual: false })).toEqual(
      await fired("ember", "ignite", { ritual: false }),
    );
  });

  it("each branch of an event runs its own callbacks", async () => {
    expect(asLog(await sequence("ash", "ember", "rekindle"))).toEqual(
      await fired("ash", "rekindle"),
    );
    expect(asLog(await sequence("ash", "blaze", "rekindle"))).toEqual(
      await fired("ash", "rekindle", { feathers: 0 }),
    );
    expect(asLog(await sequence("blaze", "blaze", "rekindle"))).toEqual(
      await fired("blaze", "rekindle"),
    );
  });

  it("a state context transition runs its callbacks in the order written", async () => {
    expect(await fired("blaze", "burn_out")).toEqual([
      "stoke",
      "channel enter",
      "chant",
      "smolder enter",
      "dim",
      "smolder exit",
      "channel exit",
      "crumble",
      "scatterSparks",
    ]);
    expect(asLog(await sequence("blaze", "ash", "burn_out"))).toEqual(
      await fired("blaze", "burn_out"),
    );
  });

  it("the builder lists branch callbacks with the machine ones", async () => {
    const ignite = await transition("ignite", "ember", "blaze");

    expect(ignite.callbacks).toEqual({
      before: ["stoke", "chant (if isRitual)", "gatherHeat"],
      around: ["channel", "shield"],
      after: ["roar", "scatterSparks"],
    });
    expect(
      (await metadata()).filter((it) => it.event === "rekindle").map((it) => [it.from, it.to]),
    ).toEqual([
      ["ash", "ember"],
      ["ash", "blaze"],
      ["blaze", "blaze"],
    ]);
    expect((await transition("rekindle", "ash", "blaze")).callbacks).toEqual({
      before: ["stoke", "chant (if isRitual)", "flare"],
      around: ["channel"],
      after: ["erupt", "scatterSparks", "sing"],
    });
    expect((await transition("rekindle", "ash", "ember")).conditions).toEqual({
      if: ["isFeathersLeft"],
      unless: [],
    });
  });

  it("the diagram action lists them in run order", async () => {
    const actions = (await new Builder(machine).build()).transitions.map((it) => it.action);

    expect(actions).toContain(
      "stoke, channel, chant (if isRitual), gatherHeat, shield, roar, scatterSparks",
    );
    expect(actions).toContain(
      "stoke, channel, chant (if isRitual), smolder, dim, crumble, scatterSparks",
    );
  });

  it("a partial build keeps the branch callbacks", async () => {
    const event = machine.events.get("burn_out")!;
    const builder = new Builder(machine);
    await builder.buildBranch(event.branches[0], event);

    expect(builder.transitionMetadata![0].callbackSequence.map((it) => it.text)).toEqual([
      "stoke",
      "channel",
      "chant (if isRitual)",
      "smolder",
      "dim",
      "smolder",
      "channel",
      "crumble",
      "scatterSparks",
    ]);
  });
});
