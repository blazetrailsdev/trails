import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { describe, expect, it } from "vitest";
import { ProcessWithNewDsl } from "../models/process-with-new-dsl.js";
import "../test-helper.js";

describe("the new dsl", () => {
  it("should not conflict with other event or state methods", async () => {
    expect(() => ProcessWithNewDsl.state()).toThrow(new RuntimeError("wrong state method"));
    expect(() => ProcessWithNewDsl.event()).toThrow(new RuntimeError("wrong event method"));
  });
});
