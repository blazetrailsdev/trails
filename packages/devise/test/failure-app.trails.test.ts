import { describe, expect, it } from "vitest";
import { constantize } from "@blazetrails/activesupport";
import "./test-helper.js";
import { Devise } from "../lib/index.js";
import { FailureApp } from "../lib/failure-app.js";
import { swap } from "./support/helpers.js";

describe("FailureApp.default_url_options", () => {
  it("reads the parent controller's default_url_options", async () => {
    const parent = constantize(Devise.parentController) as object;
    await swap(parent, { defaultUrlOptions: { host: "parent.host" } }, () => {
      expect(FailureApp.defaultUrlOptions).toEqual({ host: "parent.host" });
      expect(
        (new FailureApp() as unknown as { defaultUrlOptions: unknown }).defaultUrlOptions,
      ).toEqual({ host: "parent.host" });
    });
  });
});
