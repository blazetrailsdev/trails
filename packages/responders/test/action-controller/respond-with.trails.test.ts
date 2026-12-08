import { describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { Routes } from "../test-helper.js";

class ProcRespondWithController extends ActionController.API {
  static seen: unknown[] = [];

  static {
    this.respondTo("json");
    this.responder = (controller: unknown, resources: unknown, options: unknown) => {
      ProcRespondWithController.seen.push(["class", controller, resources, options]);
      return (controller as ActionController.API).head(":ok");
    };
  }

  async index() {
    await this.respondWith("resource");
  }

  async create() {
    await this.respondWith("resource", {
      responder: (controller: ActionController.API, resources: unknown) => {
        ProcRespondWithController.seen.push(["call", controller, resources]);
        return controller.head(":accepted");
      },
    });
  }
}

class ProcRespondWithTest extends TestCase {
  static {
    this.tests(ProcRespondWithController);
  }
}

describe("a proc responder", () => {
  it("is called with the controller, the resources and the options", async ({ task }) => {
    const tc = new ProcRespondWithTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    tc.request.accept = "application/json";

    await tc.get("index");
    expect(tc.response.status).toBe(200);
    await tc.post("create");
    expect(tc.response.status).toBe(202);

    const [[, first, resources, options], [, second, perCall]] = ProcRespondWithController.seen as [
      [string, unknown, unknown, Record<string, unknown>],
      [string, unknown, unknown],
    ];
    expect(first).toBeInstanceOf(ProcRespondWithController);
    expect(resources).toEqual(["resource"]);
    expect(Object.keys(options)).toEqual(["defaultResponse"]);
    expect(second).toBeInstanceOf(ProcRespondWithController);
    expect(perCall).toEqual(["resource"]);
  });
});
