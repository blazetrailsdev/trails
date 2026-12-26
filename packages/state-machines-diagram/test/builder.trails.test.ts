/* eslint-disable @typescript-eslint/no-explicit-any */
import "./test-helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { iseqLocationSetup } from "@blazetrails/ruby-compat/method";
import type { Machine } from "@blazetrails/state-machines";
import { Builder, Labels } from "@blazetrails/state-machines-diagram";
import { Phoenix } from "./models/phoenix.js";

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
});

describe("StateMachines::Diagram::Labels", () => {
  it("shows a function by where it is defined when that is known", () => {
    const located = () => true;
    iseqLocationSetup(located, "/app/models/phoenix.ts", 12);

    expect(Labels.conditionTokens([located, () => true])).toEqual([
      "lambda@phoenix.ts:12",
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
