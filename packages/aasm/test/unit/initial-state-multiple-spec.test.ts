/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { InitialStateProcMultiple } from "../models/initial-state-proc.js";
import { NoInitialStateMultiple } from "../models/no-initial-state.js";
import "../test-helper.js";

describe("initial states", () => {
  it("should use the first state defined if no initial state is given", async () => {
    expect(new NoInitialStateMultiple().aasm("left").currentState).toBe("read");
  });

  it("should determine initial state from the Proc results", async () => {
    let balance: any = InitialStateProcMultiple.RICH - 1;
    expect(new InitialStateProcMultiple(balance).aasm("left").currentState).toBe(
      "selling_bad_mortgages",
    );

    balance = InitialStateProcMultiple.RICH + 1;
    expect(new InitialStateProcMultiple(balance).aasm("left").currentState).toBe("retired");
  });
});
