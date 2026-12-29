/* eslint-disable @typescript-eslint/no-explicit-any */
import { Time } from "@blazetrails/date";
import { describe, expect, it } from "vitest";
import { TimestampsExample } from "../models/timestamps-example.js";
import { TimestampsWithNamedMachineExample } from "../models/timestamps-with-named-machine-example.js";
import "../test-helper.js";

describe("timestamps option", () => {
  it("calls a timestamp setter based on the state name when entering a new state", async () => {
    const object: any = new TimestampsExample();
    await expect(() => object.open()).toChange(() => object.opened_at?.constructor ?? null, {
      from: null,
      to: Time,
    });
  });

  it("overwrites any previous timestamp if a state is entered repeatedly", async () => {
    const object: any = new TimestampsExample();
    object.opened_at = Time.new(2000, 1, 1);
    await expect(() => object.open()).toChange(() => object.opened_at);
  });

  it("does nothing if there is no setter matching the new state", async () => {
    const object: any = new TimestampsExample();
    await expect(() => object.close()).not.toChange(() => object.closed_at);
  });

  it("can be turned off and on", async () => {
    const object: any = new TimestampsExample();
    object.constructor.aasm().stateMachine.config.timestamps = false;
    await expect(() => object.open()).not.toChange(() => object.opened_at);
    object.constructor.aasm().stateMachine.config.timestamps = true;
    await expect(() => object.open()).toChange(() => object.opened_at);
  });

  it("calls a timestamp setter when using a named state machine", async () => {
    const object: any = new TimestampsWithNamedMachineExample();
    await expect(() => object.open()).toChange(() => object.opened_at?.constructor ?? null, {
      from: null,
      to: Time,
    });
  });
});
