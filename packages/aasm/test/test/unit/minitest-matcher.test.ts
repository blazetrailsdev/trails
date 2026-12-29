/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, it } from "vitest";
import {
  assertEventAllowed,
  assertHaveState,
  assertTransitionsFrom,
  assertTransitionToAllowed,
  refuteEventAllowed,
  refuteHaveState,
  refuteTransitionsFrom,
  refuteTransitionToAllowed,
} from "../../../lib/minitest.js";
import { SimpleExample } from "../../models/simple-example.js";
import { SimpleMultipleExample } from "../../models/simple-multiple-example.js";
import "../../test-helper.js";

describe("StateMachineTest", () => {
  let simple: any;
  let multiple: any;
  beforeEach(() => {
    simple = new SimpleExample();
    multiple = new SimpleMultipleExample();
  });

  describe("transition_from", () => {
    it("works for simple state machines", async () => {
      await assertTransitionsFrom(simple, "initialised", { to: "filled_out", onEvent: "fill_out" });
      await refuteTransitionsFrom(simple, "initialised", { to: "authorised", onEvent: "fill_out" });
    });

    it("works for multiple state machines", async () => {
      await assertTransitionsFrom(multiple, "standing", {
        to: "walking",
        onEvent: "walk",
        on: "move",
      });
      await refuteTransitionsFrom(multiple, "standing", {
        to: "running",
        onEvent: "walk",
        on: "move",
      });

      await assertTransitionsFrom(multiple, "sleeping", {
        to: "processing",
        onEvent: "start",
        on: "work",
      });
      await refuteTransitionsFrom(multiple, "sleeping", {
        to: "sleeping",
        onEvent: "start",
        on: "work",
      });
    });
  });

  describe("allow_transition_to", () => {
    it("works for simple state machines", async () => {
      await assertTransitionToAllowed(simple, "filled_out");
      await refuteTransitionToAllowed(simple, "authorised");
    });

    it("works for multiple state machines", async () => {
      await assertTransitionToAllowed(multiple, "walking", { on: "move" });
      await refuteTransitionToAllowed(multiple, "standing", { on: "move" });

      await assertTransitionToAllowed(multiple, "processing", { on: "work" });
      await refuteTransitionToAllowed(multiple, "sleeping", { on: "work" });
    });
  });

  describe("have_state", () => {
    it("works for simple state machines", async () => {
      assertHaveState(simple, "initialised");
      refuteHaveState(simple, "filled_out");
      await simple.fillOut();
      assertHaveState(simple, "filled_out");
    });

    it("works for multiple state machines", async () => {
      assertHaveState(multiple, "standing", { on: "move" });
      refuteHaveState(multiple, "walking", { on: "move" });
      await multiple.walk();
      assertHaveState(multiple, "walking", { on: "move" });

      assertHaveState(multiple, "sleeping", { on: "work" });
      refuteHaveState(multiple, "processing", { on: "work" });
      await multiple.start();
      assertHaveState(multiple, "processing", { on: "work" });
    });
  });

  describe("allow_event", () => {
    it("works for simple state machines", async () => {
      await assertEventAllowed(simple, "fill_out");
      await refuteEventAllowed(simple, "authorise");
      await simple.fillOut();
      await assertEventAllowed(simple, "authorise");
    });

    it("works for multiple state machines", async () => {
      await assertEventAllowed(multiple, "walk", { on: "move" });
      await refuteEventAllowed(multiple, "hold", { on: "move" });
      await multiple.walk();
      await assertEventAllowed(multiple, "hold", { on: "move" });

      await assertEventAllowed(multiple, "start", { on: "work" });
      await refuteEventAllowed(multiple, "stop", { on: "work" });
      await multiple.start();
      await assertEventAllowed(multiple, "stop", { on: "work" });
    });
  });
});
