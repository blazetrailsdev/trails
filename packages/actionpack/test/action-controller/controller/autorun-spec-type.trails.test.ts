import { describe, expect, it } from "vitest";
import "../../support/abstract-unit.js";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Base } from "../../../lib/action-controller/base.js";
import { TestCase } from "../../../lib/action-controller/test-case.js";

class SpecTypeController extends Base {
  static override controllerPath(): string {
    return "spec_type";
  }

  async index() {
    await this.render({ plain: "hello" });
  }
}

class SpecTypeControllerTest extends TestCase {
  static {
    this.tests(SpecTypeController);
  }
}

registerSpecType(/^SpecTypeController$/, SpecTypeControllerTest);

const seen: SpecTypeControllerTest[] = [];

describe("SpecTypeController", () => {
  it("runs as an ActionController::TestCase", async ({ testCase }) => {
    const tc = testCase as SpecTypeControllerTest;
    expect(tc).toBeInstanceOf(TestCase);
    await tc.get("index");
    expect(tc.response.body).toBe("hello");
    seen.push(tc);
  });

  it("builds a fresh test case for the next test", ({ testCase }) => {
    expect(seen).toHaveLength(1);
    expect(testCase).not.toBe(seen[0]);
    expect((testCase as SpecTypeControllerTest).response.body).toBe("");
  });
});
