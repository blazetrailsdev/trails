/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransition } from "../../lib/aasm.js";
import { SimpleExample } from "../models/simple-example.js";
import { statics } from "../support/statics.js";
import "../test-helper.js";

describe("state machine", () => {
  let simple: any;
  beforeEach(() => {
    simple = new SimpleExample();
  });

  it("starts with an initial state", async () => {
    expect(simple.aasm().currentState).toBe("initialised");
    expect(simple).toRespondTo("isInitialised");
    expect(simple.isInitialised()).toBeTruthy();
  });

  it("allows transitions to other states", async () => {
    expect(simple).toRespondTo("fillOut");
    expect(simple).toRespondTo("fillOutBang");
    await simple.fillOutBang();
    expect(simple).toRespondTo("isFilledOut");
    expect(simple.isFilledOut()).toBeTruthy();

    expect(simple).toRespondTo("authorise");
    expect(simple).toRespondTo("authoriseBang");
    await simple.authorise();
    expect(simple).toRespondTo("isAuthorised");
    expect(simple.isAuthorised()).toBeTruthy();
  });

  it("shows the permitted transitions", async () => {
    expect(await simple.aasm().permittedTransitions()).toEqual([
      { event: "fill_out", state: "filled_out" },
      { event: "deny", state: "denied" },
    ]);

    await simple.fillOutBang();
    expect(await simple.aasm().permittedTransitions()).toEqual([
      { event: "authorise", state: "authorised" },
    ]);

    await simple.authorise();
    expect(await simple.aasm().permittedTransitions()).toEqual([]);
  });

  it("denies transitions to other states", async () => {
    await expect(simple.authorise()).rejects.toThrow(InvalidTransition);
    await expect(simple.authoriseBang()).rejects.toThrow(InvalidTransition);
    await simple.fillOut();
    await expect(simple.fillOut()).rejects.toThrow(InvalidTransition);
    await expect(simple.fillOutBang()).rejects.toThrow(InvalidTransition);
    await simple.authorise();
    await expect(simple.fillOut()).rejects.toThrow(InvalidTransition);
    await expect(simple.fillOutBang()).rejects.toThrow(InvalidTransition);
  });

  it("defines constants for each state name", async () => {
    expect(statics(SimpleExample).STATE_INITIALISED).toBe("initialised");
    expect(statics(SimpleExample).STATE_FILLED_OUT).toBe("filled_out");
    expect(statics(SimpleExample).STATE_AUTHORISED).toBe("authorised");
  });
});
