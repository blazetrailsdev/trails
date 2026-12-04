import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Timezone } from "../lib/index.js";

describe("TCTimezone", () => {
  let origDefaultDst: boolean | null;

  beforeEach(() => {
    origDefaultDst = Timezone.defaultDst;
  });

  afterEach(() => {
    Timezone.defaultDst = origDefaultDst;
  });

  it("default dst initial value", () => {
    expect(Timezone.defaultDst).toBeNull();
  });

  it("set default dst", () => {
    Timezone.defaultDst = true;
    expect(Timezone.defaultDst).toBe(true);
    Timezone.defaultDst = false;
    expect(Timezone.defaultDst).toBe(false);
    Timezone.defaultDst = null;
    expect(Timezone.defaultDst).toBeNull();
    Timezone.defaultDst = 0;
    expect(Timezone.defaultDst).toBe(true);
  });
});
