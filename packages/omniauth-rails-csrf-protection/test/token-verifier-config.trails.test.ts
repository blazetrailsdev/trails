import "@blazetrails/activesupport/testing/autorun";
import { expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";

it("loading TokenVerifier keeps ActionController::Base's forgery protection settings", async () => {
  ActionController.Base.allowForgeryProtection = false;
  ActionController.Base.requestForgeryProtectionToken = "custom";

  await import("../lib/trails-csrf-protection.js");

  expect(ActionController.Base.allowForgeryProtection).toBe(false);
  expect(ActionController.Base.requestForgeryProtectionToken).toBe("custom");
});
