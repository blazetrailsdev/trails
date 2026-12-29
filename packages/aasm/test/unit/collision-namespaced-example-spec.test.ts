/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { CollisionNamespacedExample } from "../models/collision-namespaced-example.js";
import "../test-helper.js";

describe("namespaced state machines with identical event names", () => {
  let example: any;
  beforeEach(() => {
    example = new CollisionNamespacedExample();
  });

  it("starts both machines in their initial states", async () => {
    expect(example.aasm("work").currentState).toBe("idle");
    expect(example.aasm("engine").currentState).toBe("idle");
    expect(example.isWorkIdle()).toBeTruthy();
    expect(example.isEngineIdle()).toBeTruthy();
  });

  it("defines namespaced event methods without collision", async () => {
    expect(example).toRespondTo("startWork");
    expect(example).toRespondTo("startWorkBang");
    expect(example).toRespondTo("mayStartWork");
    expect(example).toRespondTo("stopWork");
    expect(example).toRespondTo("stopWorkBang");
    expect(example).toRespondTo("mayStopWork");

    expect(example).toRespondTo("startEngine");
    expect(example).toRespondTo("startEngineBang");
    expect(example).toRespondTo("mayStartEngine");
    expect(example).toRespondTo("stopEngine");
    expect(example).toRespondTo("stopEngineBang");
    expect(example).toRespondTo("mayStopEngine");
  });

  it("does not define plain-named event methods", async () => {
    expect(example).not.toRespondTo("start");
    expect(example).not.toRespondTo("startBang");
    expect(example).not.toRespondTo("mayStart");
    expect(example).not.toRespondTo("stop");
    expect(example).not.toRespondTo("stopBang");
    expect(example).not.toRespondTo("mayStop");
  });

  it("transitions each machine independently", async () => {
    expect(example.isWorkIdle()).toBeTruthy();
    expect(example.isEngineIdle()).toBeTruthy();

    await example.startWorkBang();
    expect(example.isWorkRunning()).toBeTruthy();
    expect(example.isEngineIdle()).toBeTruthy();

    await example.startEngineBang();
    expect(example.isWorkRunning()).toBeTruthy();
    expect(example.isEngineRunning()).toBeTruthy();

    await example.stopWorkBang();
    expect(example.isWorkIdle()).toBeTruthy();
    expect(example.isEngineRunning()).toBeTruthy();
  });

  it("reports correct may_fire? for each machine", async () => {
    expect(await example.mayStartWork()).toBe(true);
    expect(await example.mayStopWork()).toBe(false);
    expect(await example.mayStartEngine()).toBe(true);
    expect(await example.mayStopEngine()).toBe(false);

    await example.startWorkBang();
    expect(await example.mayStartWork()).toBe(false);
    expect(await example.mayStopWork()).toBe(true);
    expect(await example.mayStartEngine()).toBe(true);
    expect(await example.mayStopEngine()).toBe(false);
  });

  it("supports fire/fire! via aasm instance with plain event names", async () => {
    await example.aasm("work").fireBang("start");
    expect(example.isWorkRunning()).toBeTruthy();
    expect(example.isEngineIdle()).toBeTruthy();

    await example.aasm("engine").fireBang("start");
    expect(example.isEngineRunning()).toBeTruthy();
  });
});
