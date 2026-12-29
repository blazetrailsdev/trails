/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { BasicTwoStateMachinesExample } from "../models/basic-two-state-machines-example.js";
import "../test-helper.js";

describe("on initialization", () => {
  let example: any;
  beforeEach(() => {
    example = new BasicTwoStateMachinesExample();
  });

  it("should be in the initial state", async () => {
    expect(example.aasm("search").currentState).toBe("initialised");
    expect(example.aasm("sync").currentState).toBe("unsynced");
  });
});
