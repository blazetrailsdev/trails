import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { ActionController, Mapper, type RackAppObject } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { include } from "@blazetrails/activesupport";
import { assert, assertNil } from "@blazetrails/activesupport/testing/assertions";
import { block } from "@blazetrails/ruby-compat/hash";
import { Application } from "../lib/application.js";
import { Engine } from "../lib/engine.js";
import { InfoController } from "../lib/info-controller.js";
import { Info, PropertyList } from "../lib/info.js";
import { Trails } from "../lib/trails.js";

const SOURCE_FILE = import.meta.filename;

function exactResults(tc: InstanceType<typeof TestCase>): string[] {
  return (JSON.parse(tc.response.body) as { exact: string[] }).exact;
}
function fuzzyResults(tc: InstanceType<typeof TestCase>): string[] {
  return (JSON.parse(tc.response.body) as { fuzzy: string[] }).fuzzy;
}

class InfoControllerTestApp extends Application {}

describe("InfoControllerTest", () => {
  let tc: InstanceType<typeof TestCase>;

  beforeEach(async ({ task }) => {
    Trails.application = InfoControllerTestApp.instance();
    Trails.application.config.secretKeyBase = "secret_key_base".repeat(4);

    const engine = class extends Engine {};
    engine.calledFrom(import.meta.dirname);
    engine.railtieName("blorgh");
    engine
      .instance()
      .routes()
      .draw(function () {
        this.resources("posts");
      });

    const routes = Trails.application.routes();
    routes.clearBang();
    routes.draw(function () {
      this.namespace("test", () => {
        this.get("nested_route", { to: "test#show" });
      });
      this.get("/trails/info/properties", { to: "trails/info#properties" });
      this.get("/trails/info/routes", { to: "trails/info#routes" });
      this.get("/trails/info/notes", { to: "trails/info#notes" });
      this.post("/trails/:test/properties", { to: "trails/info#properties" });
      this.put("/trails/:test/named_properties", {
        to: "trails/info#properties",
        as: "named_trails_info_properties",
      });
      this.mount(engine as unknown as RackAppObject, undefined, { at: "/blog" });
    });

    include(InfoController, routes.urlHelpers());

    tc = new TestCase(task.name);
    tc.controller = new InfoController();
    await tc.beforeSetup();
    tc.routes = routes;
    tc.request.env["REMOTE_ADDR"] = "127.0.0.1";
    Info.properties = new PropertyList();
    Info.property("Hello", "World");
  });

  afterEach(() => {
    Trails.application = null;
  });

  test("info controller does not allow remote requests", async () => {
    tc.request.env["REMOTE_ADDR"] = "example.org";
    await tc.get("properties");
    tc.assertResponse(":forbidden");
  });

  test("info controller renders an error message when request was forbidden", async () => {
    tc.request.env["REMOTE_ADDR"] = "example.org";
    await tc.get("properties");
    tc.assertSelect("p");
  });

  test("info controller allows requests when all requests are considered local", async () => {
    tc.request.env["REMOTE_ADDR"] = "example.org";
    Trails.application!.config.considerAllRequestsLocal = true;
    try {
      await tc.get("properties");
      tc.assertResponse(":success");
    } finally {
      Trails.application!.config.considerAllRequestsLocal = false;
    }
  });

  test("info controller allows local requests", async () => {
    await tc.get("properties");
    tc.assertResponse(":success");
  });

  test("info controller renders a table with properties", async () => {
    await tc.get("properties");
    tc.assertSelect("table");
  });

  test("info controller renders with routes", async () => {
    await tc.get("routes");
    tc.assertResponse(":success");
  });

  test("info controller routes shows source location", async () => {
    const was = Mapper.routeSourceLocations;
    Mapper.routeSourceLocations = true;
    try {
      const routes = Trails.application!.routes();
      let sourceLine = 0;
      routes.draw(function () {
        this.namespace("test", () => {
          sourceLine = Number(/:(\d+):\d+\)?$/.exec(new Error().stack!.split("\n")[1])![1]) + 1;
          this.get("nested_route", { to: "test#show" });
        });
        this.get("/trails/info/routes", { to: "trails/info#routes" });
      });

      await tc.get("routes");

      tc.assertSelect(
        "table tr",
        block(() => {
          tc.assertSelect("td", { text: "test_nested_route_path" });
          tc.assertSelect("td", { text: "test/test#show" });
          tc.assertSelect("td", { text: `${SOURCE_FILE}:${sourceLine}` });
        }),
      );
    } finally {
      Mapper.routeSourceLocations = was;
    }
  });

  test("info controller routes shows engine routes", async () => {
    await tc.get("routes");

    tc.assertSelect(
      "table tr",
      block(() => {
        tc.assertSelect("td", { text: "blorgh_path" });
        tc.assertSelect("td", { text: "/blog" });
        tc.assertSelect("td", { text: "posts_path" });
        tc.assertSelect("td", { text: "posts#index" });
      }),
    );
  });

  test("info controller search returns exact matches for route names", async () => {
    await tc.get("routes", { params: { query: "trails_info_" } });
    assert(exactResults(tc).length === 0, "should not match incomplete route names");

    await tc.get("routes", { params: { query: "" } });
    assert(exactResults(tc).length === 0, "should not match unnamed routes");

    await tc.get("routes", { params: { query: "trails_info_properties" } });
    assert(exactResults(tc).length === 1, "should match complete route names");
    assert(exactResults(tc).includes("/trails/info/properties(.:format)"));

    await tc.get("routes", { params: { query: "trails_info_properties_path" } });
    assert(exactResults(tc).length === 1, "should match complete route paths");
    assert(exactResults(tc).includes("/trails/info/properties(.:format)"));

    await tc.get("routes", { params: { query: "trails_info_properties_url" } });
    assert(exactResults(tc).length === 1, "should match complete route urls");
    assert(exactResults(tc).includes("/trails/info/properties(.:format)"));

    await tc.get("routes", { params: { query: "blog" } });
    assert(exactResults(tc).length === 1, "should match complete engine route paths");
    assert(exactResults(tc).includes("/blog"));
  });

  test("info controller search returns exact matches for route paths", async () => {
    await tc.get("routes", { params: { query: "trails/info/route" } });
    assert(exactResults(tc).length === 0, "should not match incomplete route paths");

    await tc.get("routes", { params: { query: "/trails/info/routes" } });
    assert(exactResults(tc).length === 1, "should match complete route paths prefixed with /");
    assert(exactResults(tc).includes("/trails/info/routes(.:format)"));

    await tc.get("routes", { params: { query: "trails/info/routes" } });
    assert(exactResults(tc).length === 1, "should match complete route paths NOT prefixed with /");
    assert(exactResults(tc).includes("/trails/info/routes(.:format)"));

    await tc.get("routes", { params: { query: "trails/info/routes.html" } });
    assert(exactResults(tc).length === 1, "should match complete route paths with optional parts");
    assert(exactResults(tc).includes("/trails/info/routes(.:format)"));

    await tc.get("routes", { params: { query: "test/nested_route" } });
    assert(
      exactResults(tc).length === 1,
      "should match complete route paths that are nested in a namespace",
    );
    assert(exactResults(tc).includes("/test/nested_route(.:format)"));
  });

  test("info controller search returns case-sensitive exact matches for HTTP Verb methods", async () => {
    await tc.get("routes", { params: { query: "GE" } });
    assert(exactResults(tc).length === 0, "should not match incomplete HTTP Verb methods");

    await tc.get("routes", { params: { query: "get" } });
    assert(exactResults(tc).length === 0, "should not case-insensitive match HTTP Verb methods");

    await tc.get("routes", { params: { query: "GET" } });
    assert(exactResults(tc).length === 4, "should match complete HTTP Verb methods");
    assert(exactResults(tc).includes("/test/nested_route(.:format)"));
    assert(exactResults(tc).includes("/trails/info/properties(.:format)"));
    assert(exactResults(tc).includes("/trails/info/routes(.:format)"));
    assert(exactResults(tc).includes("/trails/info/notes(.:format)"));
  });

  test("info controller search returns exact matches for route Controller#Action(s)", async () => {
    await tc.get("routes", { params: { query: "trails/info#propertie" } });
    assert(exactResults(tc).length === 0, "should not match incomplete route Controller#Action(s)");

    await tc.get("routes", { params: { query: "trails/info#properties" } });
    assert(exactResults(tc).length === 3, "should match complete route Controller#Action(s)");
    assert(exactResults(tc).includes("/trails/info/properties(.:format)"));
    assert(exactResults(tc).includes("/trails/:test/properties(.:format)"));
    assert(exactResults(tc).includes("/trails/:test/named_properties(.:format)"));
  });

  test("info controller returns fuzzy matches for route names", async () => {
    await tc.get("routes", { params: { query: "" } });
    assert(exactResults(tc).length === 0, "should not match unnamed routes");

    await tc.get("routes", { params: { query: "trails_info" } });
    assert(fuzzyResults(tc).length === 4, "should match incomplete route names");
    assert(fuzzyResults(tc).includes("/trails/info/properties(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/info/routes(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/info/notes(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/:test/named_properties(.:format)"));

    await tc.get("routes", { params: { query: "/trails/info/routes" } });
    assert(fuzzyResults(tc).length === 1, "should match complete route names");
    assert(fuzzyResults(tc).includes("/trails/info/routes(.:format)"));

    await tc.get("routes", { params: { query: "named_trails_info_properties_path" } });
    assert(fuzzyResults(tc).length === 1, "should match complete route paths");
    assert(fuzzyResults(tc).includes("/trails/:test/named_properties(.:format)"));

    await tc.get("routes", { params: { query: "named_trails_info_properties_url" } });
    assert(fuzzyResults(tc).length === 1, "should match complete route urls");
    assert(fuzzyResults(tc).includes("/trails/:test/named_properties(.:format)"));
  });

  test("info controller returns fuzzy matches for route paths", async () => {
    await tc.get("routes", { params: { query: "rails/:test" } });
    assert(fuzzyResults(tc).length === 2, "should match incomplete routes");
    assert(fuzzyResults(tc).includes("/trails/:test/properties(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/:test/named_properties(.:format)"));

    await tc.get("routes", { params: { query: "/trails/info/routes" } });
    assert(fuzzyResults(tc).length === 1, "should match complete routes");
    assert(fuzzyResults(tc).includes("/trails/info/routes(.:format)"));

    await tc.get("routes", { params: { query: "trails/info/routes.html" } });
    assert(fuzzyResults(tc).length === 0, "should match optional parts of route literally");
  });

  test("info controller search returns fuzzy matches for route Controller#Action(s)", async () => {
    await tc.get("routes", { params: { query: "trails/info#propertie" } });
    assert(fuzzyResults(tc).length === 3, "should match incomplete routes");
    assert(fuzzyResults(tc).includes("/trails/info/properties(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/:test/properties(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/:test/named_properties(.:format)"));

    await tc.get("routes", { params: { query: "trails/info#properties" } });
    assert(fuzzyResults(tc).length === 3, "should match complete route Controller#Action(s)");
    assert(fuzzyResults(tc).includes("/trails/info/properties(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/:test/properties(.:format)"));
    assert(fuzzyResults(tc).includes("/trails/:test/named_properties(.:format)"));
  });

  test("internal routes do not have a default params[:internal] value", async () => {
    await tc.get("properties");
    tc.assertResponse(":success");
    assertNil((tc.controller as unknown as ActionController.Base).params.get("internal"));
  });

  test("index redirects to /trails/info/routes", async () => {
    tc.routes!.draw(function () {
      this.get("/trails/info", { to: "trails/info#index" });
      this.get("/trails/info/routes", { to: "trails/info#routes" });
    });
    await tc.get("index");
    expect(tc.response.status).toBe(302);
    expect(tc.response.getHeader("location")).toBe("http://test.host/trails/info/routes");
  });
});
