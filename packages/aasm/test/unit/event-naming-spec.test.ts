/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { StateMachineWithFailedEvent } from "../models/state-machine-with-failed-event.js";
import "../test-helper.js";

describe("event naming", () => {
  let stateMachine: any;
  beforeEach(() => {
    stateMachine = new StateMachineWithFailedEvent();
  });

  it("allows an event of failed without blowing the stack aka stack level too deep", async () => {
    await stateMachine.failed();
    await expect(stateMachine.failed()).rejects.toThrow(InvalidTransition);
  });

  it("allows send as event name", async () => {
    expect(stateMachine.aasm().currentState).toBe("init");
    await stateMachine.send();
    expect(stateMachine.aasm().currentState).toBe("sent");
  });
});
