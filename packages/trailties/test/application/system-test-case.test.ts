import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SystemTestCase, vite } from "@blazetrails/actionpack/system-testing";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

class SystemTestCaseTest extends TestCase {}
include(SystemTestCaseTest, Isolation);
registerSpecType(/^SystemTestCaseTest$/, SystemTestCaseTest);

const routes = `
  import { Trails } from "@blazetrails/trailties";
  Trails.application!.routes().draw(function () {
    this.get("foo", { to: "foo#index", as: "test_foo" });
  });
`;

describe("SystemTestCaseTest", { timeout: 120_000 }, () => {
  let t: Generation & Rack;

  beforeEach(async () => {
    t = new SystemTestCaseTest("test") as unknown as Generation & Rack;
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("url helpers are delegated to a proxy class", async () => {
    await t.appFile("config/routes.ts", routes);

    await t.app("test");

    expect(Object.getOwnPropertyNames(SystemTestCase.prototype)).not.toContain("testFooUrl");
  });

  it("system tests use 127.0.0.1 in the url_options be default", async () => {
    await t.appFile("config/routes.ts", routes);

    await t.app("test");
    const rackTestCase = class extends SystemTestCase {
      static {
        this.drivenBy("rack_test");
      }
    };
    const systemTest = new rackTestCase("my_test");
    expect(rbFSend(systemTest, "testFooUrl")).toBe("http://127.0.0.1/foo");
  });

  it("system tests use Capybara.app_host in the url_options if present", async () => {
    await t.appFile("config/routes.ts", routes);

    await t.app("test");
    const systemTest = new SystemTestCase("my_test");
    const previousAppHost = vite.appHost;
    vite.appHost = "https://my_test_example.com";

    try {
      expect(rbFSend(systemTest, "testFooUrl")).toBe("https://my_test_example.com/foo");
    } finally {
      vite.appHost = previousAppHost;
    }
  });
});
