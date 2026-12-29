/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { UnknownStateMachineError } from "../../lib/aasm.js";
import { ComplexExampleMultiple } from "../models/complex-example.js";
import { SimpleMultipleExample } from "../models/simple-multiple-example.js";
import "../test-helper.js";

describe("edge cases", () => {
  describe("for classes with multiple state machines", () => {
    it("allows accessing a multiple state machine class without state machine name", async () => {
      expect(SimpleMultipleExample.aasm().states.map((s) => s.name)).toHaveLength(0);
    });

    it("do not know yet", async () => {
      const example: any = new ComplexExampleMultiple();
      expect(() => example.aasm().states()).toThrow(UnknownStateMachineError);
    });
  });
});
