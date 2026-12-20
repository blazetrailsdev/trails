import { describe, expect, it } from "vitest";
import "./test-helper.js";
import { Devise } from "../lib/index.js";
import { Delegator } from "../lib/delegator.js";

describe("Delegator#failureApp", () => {
  it("returns the scope's failure app, not the default Devise::FailureApp", () => {
    const app = new Delegator().failureApp({ "warden.options": { scope: "manager" } });
    expect(app).toBe(Devise.mappings["manager"].failureApp);
    expect(app).not.toBe(Devise.FailureApp);
  });
});
