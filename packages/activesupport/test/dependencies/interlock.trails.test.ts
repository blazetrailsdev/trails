import { describe, expect, it } from "vitest";
import { Dependencies } from "../../lib/dependencies.js";
import { deprecator } from "../../lib/deprecator.js";
import { assertDeprecated } from "../../lib/testing/deprecation.js";

describe("Interlock", () => {
  it("load_interlock is deprecated and yields", async () => {
    await assertDeprecated(/load_interlock is deprecated/, deprecator(), () => {
      expect(Dependencies.loadInterlock(() => "loaded")).toBe("loaded");
    });
  });

  it("loading is deprecated and yields", async () => {
    await assertDeprecated(/Interlock#loading is deprecated/, deprecator(), () => {
      expect(Dependencies.interlock.loading(() => "loaded")).toBe("loaded");
    });
  });

  it("permit_concurrent_loads yields without touching the lock", () => {
    expect(Dependencies.interlock.permitConcurrentLoads(() => "loaded")).toBe("loaded");
  });
});
