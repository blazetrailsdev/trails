/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { GuardParamsClass, GuardWithParams } from "../models/guard-with-params.js";
import "../test-helper.js";

describe("guards with params", () => {
  let guard: any;
  beforeEach(() => {
    guard = new GuardWithParams();
  });
  let user: any;
  beforeEach(() => {
    user = new GuardParamsClass();
  });

  it("list permitted states", async () => {
    expect((await guard.aasm().states({ permitted: true }, user)).map((s: any) => s.name)).toEqual([
      "reviewed",
    ]);
  });

  it("list no states if user is blank", async () => {
    expect((await guard.aasm().states({ permitted: true }, null)).map((s: any) => s.name)).toEqual(
      [],
    );
  });
});
