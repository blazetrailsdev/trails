import "./test-helper.js";
import { TestCase } from "@blazetrails/actionpack/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { Mapping } from "@blazetrails/devise";
import "../lib/index.js";

describe("RoutesTest", () => {
  let tc: TestCase;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    await tc.beforeSetup();
  });

  it("preserve custom controller module for registrations", () => {
    const mapping = new Mapping("users", { module: "users" });

    expect(mapping.controllers.get("registrations")).toEqual("users/registrations");
  });

  it("map new user invitation", () => {
    tc.assertRecognizes(
      { controller: "devise/invitations", action: "new" },
      { path: "users/invitation/new", method: "get" },
    );
  });

  it("map create user invitation", () => {
    tc.assertRecognizes(
      { controller: "devise/invitations", action: "create" },
      { path: "users/invitation", method: "post" },
    );
  });

  it("map accept user invitation", () => {
    tc.assertRecognizes(
      { controller: "devise/invitations", action: "edit" },
      "users/invitation/accept",
    );
  });

  it("map update user invitation", () => {
    tc.assertRecognizes(
      { controller: "devise/invitations", action: "update" },
      { path: "users/invitation", method: "put" },
    );
  });
});
