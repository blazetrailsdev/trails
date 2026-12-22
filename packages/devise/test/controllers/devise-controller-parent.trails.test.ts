import { afterAll, describe, expect, it } from "vitest";
import "@blazetrails/actionpack";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet, rbAutoloadStr } from "@blazetrails/ruby-compat/variable";
import { Devise } from "../../lib/index.js";

describe("DeviseController's parent", () => {
  const { parentController } = Devise;

  afterAll(() => {
    Devise.parentController = parentController;
    delete (TopLevel as Record<string, unknown>).Admin;
  });

  it("autoloads each segment of a namespaced parent_controller", async () => {
    rbAutoloadStr(Object, "Admin", `${import.meta.dirname}/../support/autoload/admin.ts`);
    expect(constDefined(TopLevel, "Admin")).toBe(false);

    Devise.parentController = "Admin::BaseController";
    const { DeviseController } = await import("../../lib/app/controllers/devise-controller.js");

    expect(Object.getPrototypeOf(DeviseController)).toBe(constGet(Object, "Admin::BaseController"));
  });
});
