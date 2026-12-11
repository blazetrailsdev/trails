import { describe, expect, it } from "vitest";
import { Metal } from "../../lib/action-controller/metal.js";

class RackArrayController extends Metal {
  index(): void {
    this.response = [303, { location: "/elsewhere" }, ["moved"]];
  }
}

describe("ActionController::Metal#to_a", () => {
  it("answers a Rack array assigned to response as itself", async () => {
    const [status, headers, body] = await RackArrayController.action("index")({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      "rack.input": "",
    });
    expect(status).toBe(303);
    expect(headers).toEqual({ location: "/elsewhere" });
    expect(body).toEqual(["moved"]);
  });
});
