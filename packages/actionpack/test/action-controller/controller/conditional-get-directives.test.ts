import { beforeEach, describe, it } from "vitest";
import { assertIncludes, assertNotIncludes } from "@blazetrails/activesupport/testing/assertions";
import "../../support/abstract-unit.js";
import { Base } from "../../../lib/action-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";

class ConditionalGetDirectivesController extends Base {
  async mustUnderstandAction(): Promise<void> {
    this.mustUnderstand();
    await this.render({ plain: "using must-understand directive" });
  }

  async cacheControlWithMustUnderstand(): Promise<void> {
    await this.freshWhen(null, { etag: "123", cacheControl: { mustUnderstand: true } });
    if (!this.performed) {
      await this.render({ plain: "with must-understand via cache_control" });
    }
  }

  async mustUnderstandWithoutNoStore(): Promise<void> {
    this.response.cacheControl.noCache = true;
    this.response.cacheControl.mustUnderstand = true;
    await this.render({ plain: "no-cache with must-understand" });
  }
}

describe("ConditionalGetDirectivesTest", () => {
  class ConditionalGetDirectivesTest extends TestCase {
    static {
      this.tests(ConditionalGetDirectivesController);
    }
  }

  let tc: ConditionalGetDirectivesTest;
  const assertResponse = (type: number | string): void => tc.assertResponse(type);

  beforeEach(async ({ task }) => {
    tc = new ConditionalGetDirectivesTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("must understand", async () => {
    await tc.get("mustUnderstandAction");
    assertResponse(":success");
    assertIncludes(tc.response.headers.get("Cache-Control"), "must-understand");
  });

  it("cache control with must understand", async () => {
    await tc.get("cacheControlWithMustUnderstand");
    assertResponse(":success");
    assertNotIncludes(tc.response.headers.get("Cache-Control"), "must-understand");
  });

  it("must understand without no store", async () => {
    await tc.get("mustUnderstandWithoutNoStore");
    assertResponse(":success");
    assertNotIncludes(tc.response.headers.get("Cache-Control"), "must-understand");
    assertIncludes(tc.response.headers.get("Cache-Control"), "no-cache");
  });
});
