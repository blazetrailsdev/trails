import { beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import "../test-helper.js";
import { Routes } from "../test-helper.js";
import { Customer } from "../support/models.js";

type RespondWith = { respondWith(...resources: unknown[]): Promise<unknown> };

class ApiRespondWithController extends ActionController.API {
  static {
    (this as unknown as { respondTo(...mimes: string[]): void }).respondTo("json");
  }

  async index() {
    await (this as unknown as RespondWith).respondWith([
      new Customer("Foo", 1),
      new Customer("Bar", 2),
    ]);
  }

  async create() {
    await (this as unknown as RespondWith).respondWith(new Customer("Foo", 1), {
      location: "http://test.host/",
    });
  }
}

class RespondWithAPITest extends TestCase {
  static {
    this.tests(ApiRespondWithController);
  }
}

describe("RespondWithAPITest", () => {
  let tc: RespondWithAPITest;

  beforeEach(async ({ task }) => {
    tc = new RespondWithAPITest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
  });

  it("api controller without view rendering", async () => {
    tc.request.accept = "application/json";

    await tc.get("index");
    expect(tc.response.status).toBe(200);
    let expected: unknown = [
      { name: "Foo", id: 1 },
      { name: "Bar", id: 2 },
    ];
    expect(tc.response.body).toBe(JSON.stringify(expected));

    await tc.post("create");
    expect(tc.response.status).toBe(201);
    expected = { name: "Foo", id: 1 };
    expect(tc.response.body).toBe(JSON.stringify(expected));

    const errors = { name: ["invalid"] };
    Object.defineProperty(Customer.prototype, "errors", { value: errors, configurable: true });
    try {
      await tc.post("create");
      expect(tc.response.status).toBe(422);
      expected = { errors };
      expect(tc.response.body).toBe(JSON.stringify(expected));
    } finally {
      delete (Customer.prototype as { errors?: unknown }).errors;
    }
  });
});
