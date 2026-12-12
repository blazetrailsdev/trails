import { describe, expect, it } from "vitest";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Metal } from "../../lib/action-controller/metal.js";

class RackArrayController extends Metal {
  index(): void {
    this.response = [303, { location: "/elsewhere" }, ["moved"]];
  }
}

describe("ActionController::Metal#to_a", () => {
  it("answers a Rack array assigned to response as itself", async () => {
    const [status, headers, body] = (await rbProcCall(RackArrayController.action("index"), {
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      "rack.input": "",
    })) as [number, unknown, unknown];
    expect(status).toBe(303);
    expect(headers).toEqual({ location: "/elsewhere" });
    expect(body).toEqual(["moved"]);
  });
});

describe("ActionController::Metal#set_response!", () => {
  const assigned = async () => {
    const state = { closed: false };
    const controller = new RackArrayController();
    const body = {
      each() {},
      async close() {
        await new Promise((resolve) => setTimeout(resolve, 10));
        state.closed = true;
      },
    };
    await controller.setResponseBang([200, {}, body] as never);
    return { state, controller };
  };

  it("waits for the replaced body's async close", async () => {
    const { state, controller } = await assigned();
    await controller.setResponseBang([200, {}, []]);

    expect(state.closed).toBe(true);
  });

  it("raises from response=, which cannot wait", async () => {
    const { controller } = await assigned();

    expect(() => (controller.response = [200, {}, []] as never)).toThrow(
      "response= cannot wait for a body whose close is async",
    );
  });
});
