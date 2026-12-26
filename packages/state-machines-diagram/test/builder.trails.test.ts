/* eslint-disable @typescript-eslint/no-explicit-any */
import "./test-helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { iseqLocationSetup } from "@blazetrails/ruby-compat/method";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import type { Machine } from "@blazetrails/state-machines";
import { Builder, Labels } from "@blazetrails/state-machines-diagram";
import { Phoenix } from "./models/phoenix.js";
import { Regiment } from "./models/regiment.js";

const flame = (): Machine => (Phoenix as any).stateMachines.get("flame");

describe("StateMachines::Diagram::Builder", () => {
  it("gives distinct names distinct ids", () => {
    const names = [null, "nil_state", "*", "", " ", "%2a", "é", "ember"];
    expect(names.map((name) => Builder.stateId(name))).toEqual([
      "nil_state",
      "%6e696c5f7374617465",
      "%2a",
      "%",
      "%20",
      "%253261",
      "é",
      "ember",
    ]);
  });

  it("builds the part one state or event draws", async () => {
    const machine = flame();
    const builder = new Builder(machine, { humanNames: true });

    const state = await builder.buildState(machine.states.get("ash")!);
    expect(builder.scope).toBe("State: ash");
    expect(state.title).toBe("Phoenix flame State Machine");
    expect(state.states.map((it) => it.id)).toEqual(["ember", "blaze", "ash"]);

    const event = await builder.buildEvent(machine.events.get("burn_out")!);
    expect(builder.scope).toBe("Event: burn_out");
    expect(event.transitions.map((it) => it.label)).toEqual(["burn out"]);
    expect(builder.stateMetadata!.get("ash")).toEqual({
      name: "ash",
      label: "ash",
      initial: false,
      final: false,
    });
  });

  it("labels a function callback and a function guard", async () => {
    const lambda = expect.stringMatching(/^lambda@regiment\.ts:\d+$/);
    const machine: Machine = (Regiment as any).stateMachines.get("formation");
    const builder = new Builder(machine);
    await builder.buildEvent(machine.events.get("form_wedge")!);
    expect(builder.transitionMetadata!.map((it) => [it.from, it.to, it.conditions.if])).toEqual([
      ["column", "wedge", [lambda]],
      ["line", "wedge", [lambda]],
    ]);

    await builder.buildEvent(machine.events.get("form_square")!);
    expect(builder.transitionMetadata!.map((it) => [it.from, it.callbacks.after])).toEqual([
      ["column", [lambda]],
      ["line", [lambda]],
      ["wedge", [lambda]],
    ]);
  });

  it("keeps overlapping builds apart", async () => {
    const machine = flame();
    const builder = new Builder(machine);
    const [whole, event] = await Promise.all([
      builder.build(),
      builder.buildEvent(machine.events.get("burn_out")!),
    ]);

    expect(whole.toH()).toEqual((await new Builder(machine).build()).toH());
    expect(event.transitions.length).toBe(1);
    expect(builder.diagram).toBe(event);
    expect(builder.transitionMetadata!.map((it) => it.event)).toEqual(["burn_out"]);
  });

  it("shows the name where a human name is nil or undefined", async () => {
    const node = { humanName: () => undefined };
    const builder = new Builder(flame(), { humanNames: true });
    expect((builder as any).labelOf(node, "ash")).toBe("ash");
  });

  it("refuses a branch the event does not have", async () => {
    const machine = flame();
    const [branch] = machine.events.get("ignite")!.branches;
    await expect(
      new Builder(machine).buildBranch(branch, machine.events.get("burn_out")!),
    ).rejects.toThrow(NoMethodError);
  });
});

describe("StateMachines::Diagram::Labels", () => {
  it("shows a function by where it is defined when that is known", () => {
    const located = () => true;
    iseqLocationSetup(located, "/app/models/phoenix.ts", 12);

    expect(Labels.conditionTokens([located, () => true, Array.isArray])).toEqual([
      "lambda@phoenix.ts:12",
      expect.stringMatching(/^lambda@builder\.trails\.test\.ts:\d+$/),
      "lambda",
    ]);
    expect(() => Labels.conditionTokens([0])).toThrow(ArgumentError);
    expect(() => Labels.conditionTokens([{}])).toThrow("is not a condition the core can evaluate");
    expect(Labels.conditionTokens(false)).toEqual([]);
  });

  it("joins guards that must all hold", () => {
    expect(
      Labels.guardExpression({
        if: ["isLit"],
        unless: ["!isWet"],
        ifAnyState: { gate: "open", alarm: null },
      }),
    ).toBe("isLit && !(!isWet) && ifAnyState (gate=open, alarm=nil)");
    expect(Labels.guardExpression({ if: [], unless: [] })).toBeNull();
  });
});
