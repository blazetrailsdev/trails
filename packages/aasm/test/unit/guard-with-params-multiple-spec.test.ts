/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { GuardParamsClass } from "../models/guard-with-params.js";
import { GuardWithParamsMultiple } from "../models/guard-with-params-multiple.js";
import "../test-helper.js";

describe("guards with params", () => {
  let guard: any;
  beforeEach(() => {
    guard = new GuardWithParamsMultiple();
  });
  let user: any;
  beforeEach(() => {
    user = new GuardParamsClass();
  });

  it("list permitted states", async () => {
    expect(
      (await guard.aasm("left").states({ permitted: true }, user)).map((s: any) => s.name),
    ).toEqual(["reviewed"]);
  });
});
