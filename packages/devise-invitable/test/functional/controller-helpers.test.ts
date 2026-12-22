import "../test-helper.js";
import { TestCase } from "@blazetrails/actionpack/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InvitationsController } from "../../lib/app/controllers/devise/invitations-controller.js";
import { teardown } from "../support/teardown.js";
import { ApplicationController } from "../trails-app/app/controllers/application-controller.js";

type Controller = Record<
  | "afterSignInPathFor"
  | "afterSignOutPathFor"
  | "afterInvitePathFor"
  | "afterAcceptPathFor"
  | "invalidTokenPathFor"
  | "isDeviseController",
  (...args: unknown[]) => unknown
>;

describe("ControllerHelpersTest", () => {
  class ControllerHelpersTest extends TestCase {
    static {
      this.tests(ApplicationController);
    }
  }

  let tc: ControllerHelpersTest;
  let controller: Controller;

  beforeEach(async ({ task }) => {
    tc = new ControllerHelpersTest(task.name);
    await tc.beforeSetup();
    controller = tc.controller as unknown as Controller;
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("after invite path defaults to after sign in path", async () => {
    expect(await controller.afterInvitePathFor("user")).toEqual(
      await controller.afterSignInPathFor("user"),
    );
  });

  it("after accept path defaults to after sign in path", async () => {
    expect(await controller.afterAcceptPathFor("user")).toEqual(
      await controller.afterSignInPathFor("user"),
    );
  });

  it("after invite path is customizable from application controller", () => {
    const customPath = "customized/after/invite/path";
    controller.afterInvitePathFor = (_resource) => customPath;
    expect(customPath).toEqual(controller.afterInvitePathFor("user"));
  });

  it("after invite path is customizable from application controller with invited", () => {
    const customPath = "customized/after/invite/path";
    controller.afterInvitePathFor = (_resource, _invited) => customPath;
    expect(customPath).toEqual(controller.afterInvitePathFor("user", "invited"));
  });

  it("after accept path is customizable from application controller", () => {
    const customPath = "customized/after/accept/path";
    controller.afterAcceptPathFor = (_resource) => customPath;
    expect(customPath).toEqual(controller.afterAcceptPathFor("user"));
  });

  it("is not a devise controller", () => {
    expect(!controller.isDeviseController()).toBeTruthy();
  });

  it("invitations controller respects definition for after invite path in application controller", () => {
    expect("afterInvitePathFor" in InvitationsController.prototype).toBeTruthy();
    expect(!Object.hasOwn(InvitationsController.prototype, "afterInvitePathFor")).toBeTruthy();
  });

  it("invitations controller respects definition for after accept path in application controller", () => {
    expect("afterAcceptPathFor" in InvitationsController.prototype).toBeTruthy();
    expect(!Object.hasOwn(InvitationsController.prototype, "afterAcceptPathFor")).toBeTruthy();
  });

  it("invalid token path defaults to after sign out path", () => {
    expect(controller.invalidTokenPathFor("user")).toEqual(controller.afterSignOutPathFor("user"));
  });

  it("invalid token path is customizable from application controller", () => {
    const customPath = "customized/invalid/token/path";
    controller.invalidTokenPathFor = (_resourceName) => customPath;
    expect(customPath).toEqual(controller.invalidTokenPathFor("user"));
  });
});
