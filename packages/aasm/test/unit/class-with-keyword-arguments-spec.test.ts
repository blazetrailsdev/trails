/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { ClassWithKeywordArguments } from "../models/class-with-keyword-arguments.js";
import "../test-helper.js";

describe("ClassWithKeywordArguments", () => {
  let stateMachine: any;
  beforeEach(() => {
    stateMachine = new ClassWithKeywordArguments();
  });

  describe("when using optional keyword arguments", () => {
    it("changes state successfully to closed_temporarily", async () => {
      expect(
        await stateMachine.closeTemporarilyBang({ myOptionalArg: "closed_temporarily" }),
      ).toBeTruthy();
      expect(stateMachine.myAttribute).toBe("closed_temporarily");
    });

    it("changes state successfully to closed_temporarily when optional keyword argument is not provided", async () => {
      expect(await stateMachine.closeTemporarilyBang()).toBeTruthy();
      expect(stateMachine.myAttribute).toBe("closed_forever");
    });
  });

  it("changes state successfully to closed_forever", async () => {
    expect(await stateMachine.closeForeverBang()).toBeTruthy();
    expect(stateMachine.myAttribute).toBe("closed_forever");
  });

  it("changes state successfully to closed_then_something_else", async () => {
    expect(
      await stateMachine.closeThenSomethingElseBang({
        myRequiredArg: "closed_then_something_else",
      }),
    ).toBeTruthy();
    expect(stateMachine.myAttribute).toBe("closed_then_something_else");
  });
});
