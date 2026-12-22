import { describe, it, expect } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { ActionableError, NonActionable } from "../lib/actionable-error.js";
import { assertChanges, assertPredicate, assertRaises } from "../lib/testing/assertions.js";

class NonActionableError extends StandardError {}

class DispatchableError extends StandardError {
  declare static action: typeof ActionableError.ClassMethods.action;
  static flip1 = false;
  static flip2 = false;

  static {
    include(this, ActionableError);

    this.action("Flip 1", () => {
      this.flip1 = true;
    });

    this.action("Flip 2", () => {
      this.flip2 = true;
    });
  }
}

describe("ActionableErrorTest", () => {
  it("returns all action of an actionable error", () => {
    expect(Object.keys(ActionableError.actions(DispatchableError))).toEqual(["Flip 1", "Flip 2"]);
    expect(Object.keys(ActionableError.actions(new DispatchableError()))).toEqual([
      "Flip 1",
      "Flip 2",
    ]);
  });

  it("returns no actions for non-actionable errors", () => {
    assertPredicate(ActionableError.actions(Error), (a) => Object.keys(a).length === 0);
    assertPredicate(ActionableError.actions(new Error()), (a) => Object.keys(a).length === 0);
  });

  it("dispatches actions from error and name", async () => {
    await assertChanges(
      () => DispatchableError.flip1,
      null,
      { from: false, to: true },
      () => {
        return ActionableError.dispatch(DispatchableError, "Flip 1");
      },
    );
  });

  it("cannot dispatch missing actions", async () => {
    const err = await assertRaises([NonActionable], {}, () => {
      return ActionableError.dispatch(NonActionableError, "action");
    });

    expect(err.message).toEqual('Cannot find action "action"');
  });
});
