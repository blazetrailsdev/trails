import { describe, expect, it } from "vitest";
import { Responders, VERSION } from "@blazetrails/responders";
import { Customer, Quiz } from "./support/models.js";
import { Address, Routes } from "./test-helper.js";

describe("Responders", () => {
  it("loads the gem entry and its test support", () => {
    expect(VERSION).toBe("3.2.1");
    expect(Responders.name).toBe("Responders");
    expect(Routes).toBeDefined();
    expect(new Address().isPersisted()).toBe(true);
    expect(new Customer("david", 13).isPersisted()).toBe(true);
    expect(new Quiz.Store("x", null).isPersisted()).toBe(false);
  });
});
