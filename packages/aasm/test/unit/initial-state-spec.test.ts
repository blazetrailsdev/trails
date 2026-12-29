import { describe, expect, it } from "vitest";
import { InitialStateProc } from "../models/initial-state-proc.js";
import { NoInitialState } from "../models/no-initial-state.js";
import "../test-helper.js";

describe("initial states", () => {
  it("should use the first state defined if no initial state is given", async () => {
    expect(new NoInitialState().aasm().currentState).toBe("read");
  });

  it("should determine initial state from the Proc results", async () => {
    expect(new InitialStateProc(InitialStateProc.RICH - 1).aasm().currentState).toBe(
      "selling_bad_mortgages",
    );
    expect(new InitialStateProc(InitialStateProc.RICH + 1).aasm().currentState).toBe("retired");
  });
});
