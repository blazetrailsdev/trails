/* eslint-disable @typescript-eslint/no-explicit-any */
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
    expect(simple).toRespondTo("isStanding");
    expect(simple.isStanding()).toBeTruthy();

    expect(simple.aasm("work").currentState).toBe("sleeping");
    expect(simple).toRespondTo("isSleeping");
    expect(simple.isSleeping()).toBeTruthy();
  });

  it("allows transitions to other states", async () => {
    expect(simple).toRespondTo("walk");
    expect(simple).toRespondTo("walkBang");
    await simple.walkBang();
    expect(simple).toRespondTo("isWalking");
    expect(simple.isWalking()).toBeTruthy();

    expect(simple).toRespondTo("run");
    expect(simple).toRespondTo("runBang");
    await simple.run();
    expect(simple).toRespondTo("isRunning");
    expect(simple.isRunning()).toBeTruthy();

    expect(simple).toRespondTo("start");
    expect(simple).toRespondTo("startBang");
    await simple.start();
    expect(simple).toRespondTo("isProcessing");
    expect(simple.isProcessing()).toBeTruthy();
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
      expect(simple.isSleeping()).toBeTruthy();
      expect(simple.isAnswered()).toBeTruthy();
      expect(simple).toReceive("startBang", { callOriginal: true });
      await simple.askBang();
      expect(simple.isAsked()).toBeTruthy();
      expect(simple.isProcessing()).toBeTruthy();
      expect(simple).toReceive("stopBang", { callOriginal: true });
      await simple.answerBang();
      expect(simple.isSleeping()).toBeTruthy();
      expect(simple.isAnswered()).toBeTruthy();
    });

    it("does not persist", async () => {
      expect(simple.isSleeping()).toBeTruthy();
      expect(simple.isAnswered()).toBeTruthy();
      expect(simple).toReceive("start", { callOriginal: true });
      await simple.ask();
      expect(simple.isAsked()).toBeTruthy();
      expect(simple.isProcessing()).toBeTruthy();
      expect(simple).toReceive("stop", { callOriginal: true });
      await simple.answer();
      expect(simple.isSleeping()).toBeTruthy();
      expect(simple.isAnswered()).toBeTruthy();
    });
  });
});
