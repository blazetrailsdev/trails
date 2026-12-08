import { beforeEach, describe, expect, it } from "vitest";
import "../../support/abstract-unit.js";
import { Base } from "../../../lib/action-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";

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
});
