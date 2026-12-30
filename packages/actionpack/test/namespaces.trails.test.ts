import { describe, expect, it } from "vitest";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { ActionController, ActionDispatch } from "../lib/namespaces.js";
import * as ActionPack from "../lib/index.js";
import "../lib/testing.js";

describe("ActionDispatch autoload_under testing", () => {
  it("seats IntegrationTest, TestRequest and AssertionResponse at their Ruby paths", async () => {
    for (const name of ["IntegrationTest", "TestRequest", "AssertionResponse"] as const) {
      await ActionDispatch.loadPath[await ActionDispatch._autoloads![name]()]();
      expect(rbModName(ActionDispatch[name])).toBe(`ActionDispatch::${name}`);
    }
  });
});

describe("ActionController autoload_at action_controller/test_case", () => {
  it("is resolved by the testing entry, so a class can extend ActionController.TestCase", () => {
    class PostsControllerTest extends ActionPack.ActionController.TestCase {}
    expect(ActionPack.ActionController.TestCase).toBe(ActionController.TestCase);
    expect(rbModName(ActionController.TestCase)).toBe("ActionController::TestCase");
    expect(new PostsControllerTest("x")).toBeInstanceOf(ActionController.TestCase);
    expect(ActionPack.ActionController.TestRequest).toBe(ActionController.TestRequest);
    expect(rbModName(ActionPack.ActionController.TestRequest)).toBe(
      "ActionController::TestRequest",
    );
  });
});

describe("ActionDispatch::MissingController", () => {
  it("reads its Ruby path from its seat", async () => {
    const { MissingController } = await import("../lib/action-dispatch/action-dispatch.js");
    expect(new MissingController("x").name).toBe("ActionDispatch::MissingController");
  });
});
