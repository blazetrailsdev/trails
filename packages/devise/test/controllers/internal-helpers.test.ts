import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { I18n } from "@blazetrails/activesupport";
import { rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { DeviseController } from "../../lib/app/controllers/devise-controller.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown, swap } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

class MyController extends DeviseController {}

type Internals = Record<string, (...args: unknown[]) => unknown> & {
  request: { env: Record<string, unknown> };
  flash: Promise<{ get(key: string): unknown; now: { get(key: string): unknown } }>;
};

describe("HelpersTest", () => {
  useDeviseSchema();

  class HelpersTest extends TestCase {
    declare controller: MyController;

    static {
      this.tests(MyController);
    }
  }

  let tc: HelpersTest;
  let mockWarden: Record<string, unknown>;
  let controller: Internals;

  const rootPath = () => "/";

  beforeEach(async ({ task }) => {
    tc = new HelpersTest(task.name);
    await tc.beforeSetup();
    controller = tc.controller as unknown as Internals;
    mockWarden = {};
    controller.request.env["warden"] = mockWarden;
    controller.request.env["devise.mapping"] = Devise.mappings["user"];
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardown(tc);
  });

  it("get resource name from env", () => {
    expect(controller.resourceName()).toBe("user");
  });

  it("get resource class from env", () => {
    expect(controller.resourceClass()).toBe(User);
  });

  it("get resource instance variable from env", () => {
    const user = new User();
    rbObjIvarSet(controller, "@user", user);
    expect(controller.resource()).toBe(user);
  });

  it("set resource instance variable from env", () => {
    const user = new (controller.resourceClass() as typeof User)();
    controller.setResource(user);

    expect(controller.resource()).toBe(user);
    expect(rbObjIvarGet(controller, "@user")).toBe(user);
  });

  it("get resource params from request params using resource name as key", () => {
    const userParams = { email: "shirley@templar.com" };

    Object.defineProperty(controller, "controllerName", { value: () => "sessions_controller" });

    const params = new ActionController.Parameters({ user: userParams });

    Object.defineProperty(controller, "params", { value: params });

    const resParams = (controller.resourceParams() as { permitBang(): { toH(): unknown } })
      .permitBang()
      .toH();
    expect(Object.fromEntries(resParams as Map<string, unknown>)).toEqual(userParams);
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)".
  it.skip("resources methods are not controller actions", () => {
    expect([...MyController.actionMethods()].filter((m) => !m.includes("commenter"))).toEqual([]);
  });

  it("require no authentication tests current mapping", async () => {
    const isAuthenticate = vi.fn(async () => true);
    const user = vi.fn(async () => new User());
    Object.assign(mockWarden, { isAuthenticate, user });
    const redirectTo = vi.fn(async () => 302);
    Object.defineProperty(controller, "redirectTo", { value: redirectTo });
    await controller.requireNoAuthentication();
    expect(isAuthenticate).toHaveBeenCalledWith("rememberable", { scope: "user" });
    expect(user).toHaveBeenCalledWith("user");
    expect(redirectTo).toHaveBeenCalledWith(rootPath());
  });

  it("require no authentication only checks if already authenticated if no inputs strategies are available", async () => {
    vi.spyOn(Devise.mappings["user"], "noInputStrategies", "get").mockReturnValue([]);
    const isAuthenticate = vi.fn();
    const isAuthenticated = vi.fn(async () => true);
    const user = vi.fn(async () => new User());
    Object.assign(mockWarden, { isAuthenticate, isAuthenticated, user });
    const redirectTo = vi.fn(async () => 302);
    Object.defineProperty(controller, "redirectTo", { value: redirectTo });
    await controller.requireNoAuthentication();
    expect(isAuthenticate).not.toHaveBeenCalled();
    expect(isAuthenticated).toHaveBeenCalledOnce();
    expect(isAuthenticated).toHaveBeenCalledWith("user");
    expect(user).toHaveBeenCalledWith("user");
    expect(redirectTo).toHaveBeenCalledWith(rootPath());
  });

  it("require no authentication sets a flash message", async () => {
    const isAuthenticate = vi.fn(async () => true);
    const user = vi.fn(async () => new User());
    Object.assign(mockWarden, { isAuthenticate, user });
    const redirectTo = vi.fn(async () => 302);
    Object.defineProperty(controller, "redirectTo", { value: redirectTo });
    await controller.requireNoAuthentication();
    expect(isAuthenticate).toHaveBeenCalledWith("rememberable", { scope: "user" });
    expect(user).toHaveBeenCalledWith("user");
    expect(redirectTo).toHaveBeenCalledWith(rootPath());
    expect(
      (await tc.flash()).get("alert") === I18n.t("devise.failure.already_authenticated"),
    ).toBeTruthy();
  });

  it("signed in resource returns signed in resource for current scope", async () => {
    const authenticate = vi.fn(async () => new User());
    Object.assign(mockWarden, { authenticate });
    expect(await controller.signedInResource()).toBeInstanceOf(User);
    expect(authenticate).toHaveBeenCalledWith({ scope: "user" });
  });

  it("is a devise controller", () => {
    expect(controller.isDeviseController()).toBeTruthy();
  });

  it("does not issue blank flash messages", async () => {
    vi.spyOn(I18n, "t").mockReturnValue("   ");
    await controller.setFlashMessage("notice", "send_instructions");
    expect((await tc.flash()).get("notice") == null).toBeTruthy();
  });

  it("issues non-blank flash messages normally", async () => {
    vi.spyOn(I18n, "t").mockReturnValue("non-blank");
    await controller.setFlashMessage("notice", "send_instructions");
    expect((await tc.flash()).get("notice")).toBe("non-blank");
  });

  it("issues non-blank flash.now messages normally", async () => {
    vi.spyOn(I18n, "t").mockReturnValue("non-blank");
    await controller.setFlashMessage("notice", "send_instructions", { now: true });
    expect((await tc.flash()).now.get("notice")).toBe("non-blank");
  });

  it("uses custom i18n options", async () => {
    Object.defineProperty(controller, "deviseI18nOptions", {
      value: () => ({ default: "devise custom options" }),
    });
    await controller.setFlashMessage("notice", "invalid_i18n_messagesend_instructions");
    expect((await tc.flash()).get("notice")).toBe("devise custom options");
  });

  it("allows custom i18n options to override resource_name", async () => {
    const t = vi.spyOn(I18n, "t").mockReturnValue(null);
    Object.defineProperty(controller, "deviseI18nOptions", {
      value: () => ({ resourceName: "custom_resource_name" }),
    });
    await controller.setFlashMessage("notice", "confirmed");
    expect(t).toHaveBeenCalledWith("custom_resource_name.confirmed", expect.anything());
  });

  it("navigational_formats not returning a wild card", async () => {
    await swap(Devise, { navigationalFormats: ["*/*", ":html"] }, () => {
      expect((controller.navigationalFormats() as unknown[]).includes("*/*")).toBeFalsy();
    });
  });
});
