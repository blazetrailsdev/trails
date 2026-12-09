import { describe, expect, it } from "vitest";
import "./test-helper.js";
import { Devise } from "../lib/index.js";

describe("FailureApp boot", () => {
  it("is seated by the devise.failure_app initializer", () => {
    expect(Devise.FailureApp).toBeTypeOf("function");
  });
});
