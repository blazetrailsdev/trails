/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { SimpleExampleWithGuardArgs } from "../models/simple-example-with-guard-args.js";
import { SimpleExample } from "../models/simple-example.js";
import { SimpleMultipleExample } from "../models/simple-multiple-example.js";
import "../../lib/rspec.js";
import "../test-helper.js";

describe("state machine", () => {
  let simple: any;
  beforeEach(() => {
    simple = new SimpleExample();
  });
  let multiple: any;
  beforeEach(() => {
    multiple = new SimpleMultipleExample();
  });

  describe("transition_from", () => {
    it("works for simple state machines", async () => {
      await expect(simple).toTransitionFrom("initialised", {
        to: "filled_out",
        onEvent: "fill_out",
      });
      await expect(simple).not.toTransitionFrom("initialised", {
        to: "authorised",
        onEvent: "fill_out",
      });
      await expect(simple).not.toTransitionFrom("authorised", {
        to: "filled_out",
        onEvent: "fill_out",
      });
    });

    it("works for multiple state machines", async () => {
      await expect(multiple).toTransitionFrom("standing", {
        to: "walking",
        onEvent: "walk",
        on: "move",
      });
      await expect(multiple).not.toTransitionFrom("standing", {
        to: "running",
        onEvent: "walk",
        on: "move",
      });
      await expect(multiple).not.toTransitionFrom("running", {
        to: "walking",
        onEvent: "walk",
        on: "move",
      });

      await expect(multiple).toTransitionFrom("sleeping", {
        to: "processing",
        onEvent: "start",
        on: "work",
      });
      await expect(multiple).not.toTransitionFrom("sleeping", {
        to: "sleeping",
        onEvent: "start",
        on: "work",
      });
      await expect(multiple).not.toTransitionFrom("processing", {
        to: "sleeping",
        onEvent: "start",
        on: "work",
      });
    });
  });

  describe("allow_transition_to", () => {
    it("works for simple state machines", async () => {
      await expect(simple).toAllowTransitionTo("filled_out");
      await expect(simple).not.toAllowTransitionTo("authorised");
    });

    it("works for multiple state machines", async () => {
      await expect(multiple).toAllowTransitionTo("walking", { on: "move" });
      await expect(multiple).not.toAllowTransitionTo("standing", { on: "move" });

      await expect(multiple).toAllowTransitionTo("processing", { on: "work" });
      await expect(multiple).not.toAllowTransitionTo("sleeping", { on: "work" });
    });
  });

  describe("have_state", () => {
    it("works for simple state machines", async () => {
      expect(simple).toHaveState("initialised");
      expect(simple).not.toHaveState("filled_out");
      await simple.fillOut();
      expect(simple).toHaveState("filled_out");
    });

    it("works for multiple state machines", async () => {
      expect(multiple).toHaveState("standing", { on: "move" });
      expect(multiple).not.toHaveState("walking", { on: "move" });
      await multiple.walk();
      expect(multiple).toHaveState("walking", { on: "move" });

      expect(multiple).toHaveState("sleeping", { on: "work" });
      expect(multiple).not.toHaveState("processing", { on: "work" });
      await multiple.start();
      expect(multiple).toHaveState("processing", { on: "work" });
    });
  });

  describe("allow_event", () => {
    it("works for simple state machines", async () => {
      await expect(simple).toAllowEvent("fill_out");
      await expect(simple).not.toAllowEvent("authorise");
      await simple.fillOut();
      await expect(simple).toAllowEvent("authorise");
    });

    it("works with custom arguments", async () => {
      const example: any = new SimpleExampleWithGuardArgs();
      await expect(example).toAllowEvent("fill_out_with_args", { with: [true] });
      await expect(example).not.toAllowEvent("fill_out_with_args", { with: [false] });
    });

    it("works for multiple state machines", async () => {
      await expect(multiple).toAllowEvent("walk", { on: "move" });
      await expect(multiple).not.toAllowEvent("hold", { on: "move" });
      await multiple.walk();
      await expect(multiple).toAllowEvent("hold", { on: "move" });

      await expect(multiple).toAllowEvent("start", { on: "work" });
      await expect(multiple).not.toAllowEvent("stop", { on: "work" });
      await multiple.start();
      await expect(multiple).toAllowEvent("stop", { on: "work" });
    });
  });
});
