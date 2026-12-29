/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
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
    expect(example.isWorkIdle()).toBe(true);
    expect(example.isEngineIdle()).toBe(true);
  });

  it("defines namespaced event methods without collision", async () => {
    expect(rbObjRespondTo(example, "startWork")).toBe(true);
    expect(rbObjRespondTo(example, "startWorkBang")).toBe(true);
    expect(rbObjRespondTo(example, "mayStartWork")).toBe(true);
    expect(rbObjRespondTo(example, "stopWork")).toBe(true);
    expect(rbObjRespondTo(example, "stopWorkBang")).toBe(true);
    expect(rbObjRespondTo(example, "mayStopWork")).toBe(true);

    expect(rbObjRespondTo(example, "startEngine")).toBe(true);
    expect(rbObjRespondTo(example, "startEngineBang")).toBe(true);
    expect(rbObjRespondTo(example, "mayStartEngine")).toBe(true);
    expect(rbObjRespondTo(example, "stopEngine")).toBe(true);
    expect(rbObjRespondTo(example, "stopEngineBang")).toBe(true);
    expect(rbObjRespondTo(example, "mayStopEngine")).toBe(true);
  });

  it("does not define plain-named event methods", async () => {
    expect(rbObjRespondTo(example, "start")).toBe(false);
    expect(rbObjRespondTo(example, "startBang")).toBe(false);
    expect(rbObjRespondTo(example, "mayStart")).toBe(false);
    expect(rbObjRespondTo(example, "stop")).toBe(false);
    expect(rbObjRespondTo(example, "stopBang")).toBe(false);
    expect(rbObjRespondTo(example, "mayStop")).toBe(false);
  });

  it("transitions each machine independently", async () => {
    expect(example.isWorkIdle()).toBe(true);
    expect(example.isEngineIdle()).toBe(true);

    await example.startWorkBang();
    expect(example.isWorkRunning()).toBe(true);
    expect(example.isEngineIdle()).toBe(true);

    await example.startEngineBang();
    expect(example.isWorkRunning()).toBe(true);
    expect(example.isEngineRunning()).toBe(true);

    await example.stopWorkBang();
    expect(example.isWorkIdle()).toBe(true);
    expect(example.isEngineRunning()).toBe(true);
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
    expect(example.isWorkRunning()).toBe(true);
    expect(example.isEngineIdle()).toBe(true);

    await example.aasm("engine").fireBang("start");
    expect(example.isEngineRunning()).toBe(true);
  });
});
