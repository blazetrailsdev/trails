/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { DoubleDefiner } from "../models/double-definer.js";
import "../support/receive.js";
import "../test-helper.js";

describe("when redefining states", () => {
  let definer: any;
  beforeEach(() => {
    definer = new DoubleDefiner();
  });

  it("allows extending states", async () => {
    expect(definer).toReceive("doEnter");
    await definer.finish();
  });

  it("allows extending events", async () => {
    expect(definer).toReceive("doOnTransition");
    await definer.finish();
  });
});
