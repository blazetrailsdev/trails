/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { SimpleMultipleExample } from "../models/simple-multiple-example.js";
import "../support/receive.js";
import { statics } from "../support/statics.js";
import "../test-helper.js";

describe("state machine", () => {
  let simple: any;
  beforeEach(() => {
    simple = new SimpleMultipleExample();
  });

  it("starts with an initial state", async () => {
    expect(simple.aasm("move").currentState).toBe("standing");
    expect(rbObjRespondTo(simple, "isStanding")).toBe(true);
    expect(simple.isStanding()).toBe(true);

    expect(simple.aasm("work").currentState).toBe("sleeping");
    expect(rbObjRespondTo(simple, "isSleeping")).toBe(true);
    expect(simple.isSleeping()).toBe(true);
  });

  it("allows transitions to other states", async () => {
    expect(rbObjRespondTo(simple, "walk")).toBe(true);
    expect(rbObjRespondTo(simple, "walkBang")).toBe(true);
    await simple.walkBang();
    expect(rbObjRespondTo(simple, "isWalking")).toBe(true);
    expect(simple.isWalking()).toBe(true);

    expect(rbObjRespondTo(simple, "run")).toBe(true);
    expect(rbObjRespondTo(simple, "runBang")).toBe(true);
    await simple.run();
    expect(rbObjRespondTo(simple, "isRunning")).toBe(true);
    expect(simple.isRunning()).toBe(true);

    expect(rbObjRespondTo(simple, "start")).toBe(true);
    expect(rbObjRespondTo(simple, "startBang")).toBe(true);
    await simple.start();
    expect(rbObjRespondTo(simple, "isProcessing")).toBe(true);
    expect(simple.isProcessing()).toBe(true);
  });

  it("denies transitions to other states", async () => {
    await expect(simple.hold()).rejects.toThrow(InvalidTransition);
    await expect(simple.holdBang()).rejects.toThrow(InvalidTransition);
    await simple.walk();
    await expect(simple.walk()).rejects.toThrow(InvalidTransition);
    await expect(simple.walkBang()).rejects.toThrow(InvalidTransition);
    await simple.run();
    await expect(simple.walk()).rejects.toThrow(InvalidTransition);
    await expect(simple.walkBang()).rejects.toThrow(InvalidTransition);

    await expect(simple.stop()).rejects.toThrow(InvalidTransition);
    await expect(simple.stopBang()).rejects.toThrow(InvalidTransition);
    await simple.start();
    await expect(simple.start()).rejects.toThrow(InvalidTransition);
    await expect(simple.startBang()).rejects.toThrow(InvalidTransition);
    await simple.stop();
  });

  it("defines constants for each state name", async () => {
    expect(statics(SimpleMultipleExample).STATE_STANDING).toBe("standing");
    expect(statics(SimpleMultipleExample).STATE_WALKING).toBe("walking");
    expect(statics(SimpleMultipleExample).STATE_RUNNING).toBe("running");

    expect(statics(SimpleMultipleExample).STATE_SLEEPING).toBe("sleeping");
    expect(statics(SimpleMultipleExample).STATE_PROCESSING).toBe("processing");
    expect(statics(SimpleMultipleExample).STATE_RUNNING).toBe("running");
  });

  describe("triggers binding_events in bindind_state_machine", () => {
    it("does persist", async () => {
      expect(simple.isSleeping()).toBe(true);
      expect(simple.isAnswered()).toBe(true);
      expect(simple).toReceive("startBang", { callOriginal: true });
      await simple.askBang();
      expect(simple.isAsked()).toBe(true);
      expect(simple.isProcessing()).toBe(true);
      expect(simple).toReceive("stopBang", { callOriginal: true });
      await simple.answerBang();
      expect(simple.isSleeping()).toBe(true);
      expect(simple.isAnswered()).toBe(true);
    });

    it("does not persist", async () => {
      expect(simple.isSleeping()).toBe(true);
      expect(simple.isAnswered()).toBe(true);
      expect(simple).toReceive("start", { callOriginal: true });
      await simple.ask();
      expect(simple.isAsked()).toBe(true);
      expect(simple.isProcessing()).toBe(true);
      expect(simple).toReceive("stop", { callOriginal: true });
      await simple.answer();
      expect(simple.isSleeping()).toBe(true);
      expect(simple.isAnswered()).toBe(true);
    });
  });
});
