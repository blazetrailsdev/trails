import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import type { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { testCase } from "../test-helper.js";
import { AssignsController } from "../dummy/app/controllers/assigns-controller.js";
import { ViewAssignsController } from "../dummy/app/controllers/view-assigns-controller.js";

type Assigns = HashWithIndifferentAccess<unknown>;

class AssignsControllerTest extends TestCase {
  static {
    this.tests(AssignsController);
  }
}

describe("AssignsControllerTest", () => {
  const tc = testCase(AssignsControllerTest);

  it("assigns", async () => {
    await tc().process("testAssigns");
    expect(tc().assigns("foo")).toEqual("foo");
    expect(tc().assigns("foo")).toEqual("foo");
    expect((tc().assigns() as Assigns).get("foo")).toEqual("foo");
    expect((tc().assigns() as Assigns).get("foo")).toEqual("foo");

    const expectedHash = { foo: "bar" };
    expect(tc().assigns("fooHash")).toEqual(expectedHash);
  });

  it("view assigns", async () => {
    tc().controller = new ViewAssignsController();
    await tc().process("testAssigns");
    expect(tc().assigns("foo")).toBeNil();
    expect((tc().assigns() as Assigns).get("foo")).toBeNil();
    expect(tc().assigns("bar")).toEqual("bar");
    expect((tc().assigns() as Assigns).get("bar")).toEqual("bar");
  });
});
