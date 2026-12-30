import { describe, expect, it, vi } from "vitest";
import { ActionController, Request } from "@blazetrails/actionpack";
import { include } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Controller } from "../lib/controller.js";

class UnawaitedRedirectController extends ActionController.Base {
  redirected?: Promise<unknown>;
  performedOnReturn?: boolean;
  defaultRender = vi.fn();

  index(): void {
    this.redirected = this.redirectTo("/posts");
    this.performedOnReturn = this.performed;
  }

  toNil(): void {
    this.redirected = this.redirectTo(null);
  }
}
include(UnawaitedRedirectController, Controller);

describe("Controller#redirect_to with no inertia option, not awaited", () => {
  async function dispatch(action: string): Promise<UnawaitedRedirectController> {
    const controller = new UnawaitedRedirectController();
    const request = new Request({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      HTTP_HOST: "test.host",
      "rack.url_scheme": "http",
      "rack.input": new StringIO(""),
    });
    await controller.dispatch(
      action,
      request,
      await UnawaitedRedirectController.makeResponseBang(request),
    );
    return controller;
  }

  it("is performed when it returns, with no implicit render (controller.rb:93-101)", async () => {
    const controller = await dispatch("index");
    expect(controller.performedOnReturn).toBe(true);
    expect(controller.defaultRender).not.toHaveBeenCalled();
    expect(controller.response.status).toBe(302);
    expect(await controller.redirected).toBe(302);
  });

  it("raises in the action", async () => {
    await expect(dispatch("toNil")).rejects.toThrow("Cannot redirect to nil!");
  });
});
