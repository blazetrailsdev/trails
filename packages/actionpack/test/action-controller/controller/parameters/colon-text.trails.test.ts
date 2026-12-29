import { describe, expect, it } from "vitest";
import { Utils } from "@blazetrails/rack";
import { Parameters } from "../../../../lib/action-controller/metal/strong-parameters.js";

describe("a request parameter that starts with a colon", () => {
  const params = new Parameters(Utils.parseNestedQuery(":admin=1&name=:)"));

  it("is not the parameter without the colon", () => {
    expect(params.get("admin")).toBeUndefined();
    expect(params.hasKey(Symbol.for("admin") as never)).toBe(false);
    expect(params.get(":admin")).toBe("1");
    expect(params.permit("admin", "name").toHash()).toEqualRuby({ name: ":)" });
  });

  it("keeps its value", () => {
    expect(params.get("name")).toBe(":)");
    expect(params.get(Symbol.for("name") as never)).toBe(":)");
  });
});
