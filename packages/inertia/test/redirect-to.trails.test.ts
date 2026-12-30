import { describe, expect, it, vi } from "vitest";
import { ActionController, Request } from "@blazetrails/actionpack";
import { include, Notifications } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Controller } from "../lib/controller.js";
import { InertiaRequest } from "../lib/extensions/request.js";

class UnawaitedRedirectController extends ActionController.Base {
  redirected?: unknown;
  statusOnReturn?: number;
  performedOnReturn?: boolean;
  defaultRender = vi.fn();

  index(): void {
    this.redirected = this.redirectTo("/posts");
    this.performedOnReturn = this.performed;
  }

  fullPage(): void {
    this.redirected = this.redirectTo("/posts", { inertia: { fullPage: true } } as object);
    this.performedOnReturn = this.performed;
    this.statusOnReturn = this.status;
  }

  toNil(): void {
    this.redirected = this.redirectTo(null);
  }
}
include(UnawaitedRedirectController, Controller);
include(Request, InertiaRequest);

describe("Controller#redirect_to that stores nothing in the session, not awaited", () => {
  async function dispatch(action: string, env = {}): Promise<UnawaitedRedirectController> {
    const controller = new UnawaitedRedirectController();
    const request = new Request({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      HTTP_HOST: "test.host",
      "rack.url_scheme": "http",
      "rack.input": new StringIO(""),
      ...env,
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
    expect(controller.redirected).toBe(302);
  });

  it("converts a full-page redirect before it returns (controller.rb:98-100,236-240)", async () => {
    const events: Record<string, unknown>[] = [];
    const subscriber = Notifications.subscribe("redirect_to.action_controller", (event) => {
      events.push(event.payload);
    });
    try {
      const controller = await dispatch("fullPage", { HTTP_X_INERTIA: "true" });
      expect(controller.performedOnReturn).toBe(true);
      expect(controller.statusOnReturn).toBe(409);
      expect(controller.defaultRender).not.toHaveBeenCalled();
      expect(controller.response.headers.get("X-Inertia-Location")).toBe("http://test.host/posts");
      expect(controller.redirected).toBe(302);
      expect(events).toMatchObject([{ status: 302, location: "http://test.host/posts" }]);
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("raises in the action", async () => {
    await expect(dispatch("toNil")).rejects.toThrow("Cannot redirect to nil!");
  });
});
