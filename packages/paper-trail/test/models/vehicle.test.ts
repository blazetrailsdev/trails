import { describe, expect, it } from "vitest";
import "../spec-helper.js";
import { Vehicle } from "../dummy-app/app/models.js";

describe("Vehicle", () => {
  it("is expected not to be versioned", () => {
    expect(new Vehicle()).not.beVersioned();
  });
});
