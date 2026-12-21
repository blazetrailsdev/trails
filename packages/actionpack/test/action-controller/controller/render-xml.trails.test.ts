import { beforeEach, describe, expect, it } from "vitest";
import "../../support/abstract-unit.js";
import { Base } from "../../../lib/action-controller/base.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { ActionNotFound } from "../../../lib/abstract-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";
import { TestResponse } from "../../../lib/action-dispatch/testing/test-response.js";

describe("RenderXmlTest (trails)", () => {
  class TestController extends Base {
    static override controllerPath(): string {
      return "test";
    }

    async renderArray() {
      await this.render({ xml: [], root: "people" } as Record<string, unknown>);
    }

    async renderArrayWithOwnToXml() {
      await this.render({ xml: Object.assign([], { toXml: () => "<own/>" }) });
    }

    async renderHash() {
      await this.render({ xml: { name: "David" } });
    }

    async renderRbHash() {
      const hash = new Hash<string, string>();
      hash.set("name", "David");
      await this.render({ xml: hash });
    }

    async renderString() {
      await this.render({ xml: "<plain/>" });
    }
  }

  class RenderXmlTest extends TestCase {
    static {
      this.tests(TestController);
    }
  }

  let tc: RenderXmlTest;

  beforeEach(async ({ task }) => {
    tc = new RenderXmlTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("renders a native Array through Array#to_xml", async () => {
    await tc.get("renderArray");
    expect(tc.response.body).toContain('<people type="array"/>');
  });

  it("prefers an array's own to_xml", async () => {
    await tc.get("renderArrayWithOwnToXml");
    expect(tc.response.body).toBe("<own/>");
  });

  it("renders a plain-object Hash through Hash#to_xml", async () => {
    await tc.get("renderHash");
    expect(tc.response.body).toContain("<hash>");
    expect(tc.response.body).toContain("<name>David</name>");
  });

  it("renders a ruby-compat Hash through Hash#to_xml", async () => {
    await tc.get("renderRbHash");
    expect(tc.response.body).toContain("<name>David</name>");
  });

  it("returns a String as is", async () => {
    await tc.get("renderString");
    expect(tc.response.body).toBe("<plain/>");
  });

  it("raises ActionNotFound for an implicit action with no template", async () => {
    let error: unknown;
    try {
      await tc.get("implicitWithoutTemplate", { format: "atom" });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ActionNotFound);
    expect((error as Error).message).toBe(
      "The action 'implicitWithoutTemplate' could not be found for TestController",
    );
    expect((tc.response as TestResponse).parsedBody).toBeTypeOf("function");
  });
});
