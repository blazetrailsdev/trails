import { afterEach, beforeEach, describe, it } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import {
  assertEqual,
  assertIncludes,
  assertMatch,
} from "@blazetrails/activesupport/testing/assertions";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/index.js";
import "../lib/health-controller.js";

class HealthControllerTestApp extends Application {}

describe("HealthControllerTest", () => {
  let tc: InstanceType<typeof TestCase>;

  beforeEach(async ({ task }) => {
    Trails.application = HealthControllerTestApp.instance();
    Trails.application.config.secretKeyBase = "secret_key_base".repeat(4);
    const routes = Trails.application.routes();
    routes.clearBang();
    routes.draw(function () {
      this.get("/up", { to: "trails/health#show", as: "trails_health_check" });
    });

    class HealthControllerTest extends TestCase {}
    HealthControllerTest.tests(Trails.HealthController);
    tc = new HealthControllerTest(task.name);
    await tc.beforeSetup();
    tc.routes = routes;
  });

  afterEach(() => {
    Trails.application = null;
  });

  it("health controller renders green success page in HTML", async () => {
    await tc.get("show", { format: "html" });
    tc.assertResponse(":success");
    assertMatch(/background-color: green/, tc.response.body);
  });

  it("health controller renders red internal server error page in HTML", async () => {
    Object.assign(tc.controller, {
      renderUp() {
        throw new Error("some exception");
      },
    });
    await tc.get("show", { format: "html" });
    tc.assertResponse(":internal_server_error");
    assertMatch(/background-color: red/, tc.response.body);
  });

  it("health controller returns JSON success response", async () => {
    await tc.get("show", { format: "json" });
    tc.assertResponse(":success");
    assertIncludes(tc.response.contentType as string, "application/json");

    const jsonResponse = JSON.parse(tc.response.body);
    assertEqual("up", jsonResponse["status"]);
    assertIncludes(Object.keys(jsonResponse), "timestamp");
    assertMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/, jsonResponse["timestamp"]);
  });

  it("health controller returns JSON error response", async () => {
    Object.assign(tc.controller, {
      renderUp() {
        throw new Error("some exception");
      },
    });
    await tc.get("show", { format: "json" });
    tc.assertResponse(":internal_server_error");
    assertIncludes(tc.response.contentType as string, "application/json");

    const jsonResponse = JSON.parse(tc.response.body);
    assertEqual("down", jsonResponse["status"]);
    assertIncludes(Object.keys(jsonResponse), "timestamp");
    assertMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/, jsonResponse["timestamp"]);
  });
});
