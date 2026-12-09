import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { Trails } from "@blazetrails/trailties";
import "./test-helper.js";
import { Devise } from "../lib/index.js";

describe("RailsTest", () => {
  it("correct initializer position", () => {
    const initializer = [...Devise.Engine!.initializers].find((i) => i.name === "devise.omniauth")!;
    expect(initializer.after).toEqual("load_config_initializers");
    expect(initializer.before).toEqual("build_middleware_stack");
  });

  it("deprecator is added to application deprecators", () => {
    expect(Trails.application!.deprecators.get("devise")).not.toBeNil();
  });
});
