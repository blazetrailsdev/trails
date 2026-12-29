/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { StateMachine } from "../../lib/aasm.js";
import { State } from "../../lib/core/state.js";
import { Conversation } from "../models/conversation.js";
import { double } from "../support/double.js";
import "../support/receive.js";
import { withoutI18n } from "../support/without-i18n.js";
import "../test-helper.js";

describe("State", () => {
  let stateMachine: StateMachine;
  let name: string;
  let options: any;

  beforeEach(() => {
    stateMachine = new StateMachine("name");
    name = "astate";
    options = { crazyCustomKey: "key" };
  });

  function newState(others: any = {}): any {
    return new State(name, Conversation, stateMachine, { ...options, ...others });
  }

  it("should set the name", () => {
    const state = newState();
    expect(state.name).toBe("astate");
  });

  describe("#display_name", () => {
    describe("without options", () => {
      describe("without I18n", () => {
        withoutI18n();

        it("should set the display_name from name", () => {
          expect(newState().displayName).toBe("Astate");
        });
      });
    });

    describe("with :display option", () => {
      it("should set the display_name from options", () => {
        expect(newState({ display: "A State" }).displayName).toBe("A State");
      });
    });
  });

  it("should set the options and expose them as options", () => {
    expect(newState().options).toEqual(options);
  });

  it("should be equal to a symbol of the same name", () => {
    expect(newState().equals("astate")).toBe(true);
  });

  it("should be equal to a State of the same name", () => {
    expect(newState().equals(newState())).toBe(true);
  });

  it("should send a message to the record for an action if the action is present as a symbol", () => {
    const state = newState({ entering: "foo" });

    const record = double();
    expect(record).toReceive("foo");

    state.fireCallbacks("entering", record);
  });

  it("should send a message to the record for an action if the action is present as a string", () => {
    const state = newState({ entering: "foo" });

    const record = double();
    expect(record).toReceive("foo");

    state.fireCallbacks("entering", record);
  });

  it("should send a message to the record for each action", () => {
    const state = newState({ entering: ["a", "b", "c", (r: any) => r.foobar()] });

    const record = double();
    expect(record).toReceive("a");
    expect(record).toReceive("b");
    expect(record).toReceive("c");
    expect(record).toReceive("foobar");

    state.fireCallbacks("entering", record, record);
  });

  it("should stop calling actions if one of them raises :halt_aasm_chain", () => {
    const state = newState({ entering: ["a", "b", "c"] });

    const record = double();
    expect(record).toReceive("a");
    expect(record).toReceive("b", { calls: () => kernelThrow(":halt_aasm_chain") });
    expect(record).not.toReceive("c");

    state.fireCallbacks("entering", record);
  });

  it("should call a proc, passing in the record for an action if the action is present", () => {
    const state = newState({ entering: (r: any) => r.foobar() });

    const record = double();
    expect(record).toReceive("foobar");

    state.fireCallbacks("entering", record, record);
  });
});
