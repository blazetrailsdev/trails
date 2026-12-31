import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { include } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/action-controller/base.js";
import { Live } from "../../../lib/action-controller/metal/live.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { describe, expect, it, vi } from "vitest";
import {
  _computeRedirectToLocation,
  _handlePathRelativeRedirect,
} from "../../../lib/action-controller/metal/redirecting.js";

describe("_computeRedirectToLocation", () => {
  const request = { protocol: "http://", hostWithPort: () => "test.host" };
  type Host = ThisParameterType<typeof _computeRedirectToLocation>;

  function compute(options: unknown): { location: string; urlFor: ReturnType<typeof vi.fn> } {
    const urlFor = vi.fn(() => "http://test.host/");
    const host = { _computeRedirectToLocation, _handlePathRelativeRedirect, urlFor };
    const location = _computeRedirectToLocation.call(host, request as never, options);
    return { location, urlFor };
  }

  it("passes a Symbol to url_for instead of joining it to the host", () => {
    const { location, urlFor } = compute(Symbol.for("root"));
    expect(urlFor).toHaveBeenCalledWith(Symbol.for("root"));
    expect(location).toBe("http://test.host/");
  });

  it("joins a path String to the host", () => {
    const { location, urlFor } = compute("/things");
    expect(urlFor).not.toHaveBeenCalled();
    expect(location).toBe("http://test.host/things");
  });

  it("takes the String arm for text that starts with a colon", () => {
    const host = {
      _computeRedirectToLocation,
      _handlePathRelativeRedirect: vi.fn(),
      urlFor: vi.fn(),
    };
    const location = _computeRedirectToLocation.call(
      host as unknown as Host,
      request as never,
      ":admin",
    );
    expect(host._handlePathRelativeRedirect).toHaveBeenCalledWith(":admin");
    expect(host.urlFor).not.toHaveBeenCalled();
    expect(location).toBe("http://test.host:admin");
  });
});

class ColonRedirectController extends Base {
  async create(): Promise<void> {
    await this.redirectTo(this.params.get("return_to") as string);
  }

  async named(): Promise<void> {
    await this.redirectTo(Symbol.for("admin"));
  }

  adminUrl(): string {
    return "http://test.host/admin";
  }
}

describe("redirect_to a request parameter that starts with a colon", () => {
  async function location(action: string, returnTo: string): Promise<string> {
    const controller = new ColonRedirectController();
    const request = new Request({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      HTTP_HOST: "test.host",
      QUERY_STRING: `return_to=${encodeURIComponent(returnTo)}`,
      "rack.url_scheme": "http",
      "rack.input": new StringIO(""),
    });
    await controller.dispatch(action, request, await Response.new());
    return String(controller.response.location);
  }

  it("never calls the named route the text spells", async () => {
    expect(await location("create", ":admin")).toBe("http://test.host:admin");
  });

  it("calls the named route for Symbol.for", async () => {
    expect(await location("named", "")).toBe("http://test.host/admin");
  });
});

class UnawaitedRedirectController extends Base {
  redirected?: number | Promise<number>;
  performedOnReturn?: boolean;
  defaultRender = vi.fn();

  index(): void {
    this.redirected = this.redirectTo("/rfcs?status=draft");
    this.performedOnReturn = this.performed;
  }

  back(): void {
    this.redirected = this.redirectBackOrTo("/rfcs", { status: 303 });
    this.performedOnReturn = this.performed;
  }

  toNil(): void {
    this.redirected = this.redirectTo(null);
  }
}

class UnawaitedLiveRedirectController extends UnawaitedRedirectController {}
include(UnawaitedLiveRedirectController, Live);

describe("an action that does not await redirect_to", () => {
  it("is performed in a Live controller, whose buffer write does not wait (live.rb:310-314)", async () => {
    const controller = new UnawaitedLiveRedirectController();
    const request = new Request({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      HTTP_HOST: "test.host",
      "rack.url_scheme": "http",
      "rack.input": new StringIO(""),
    });
    await controller.dispatch(
      "index",
      request,
      await UnawaitedLiveRedirectController.makeResponseBang(request),
    );
    expect(controller.performedOnReturn).toBe(true);
    expect(controller.defaultRender).not.toHaveBeenCalled();
    expect(controller.response.status).toBe(302);
    expect(controller.response.location).toBe("http://test.host/rfcs?status=draft");
    expect(controller.redirected).toBe(302);
  });

  it("is performed when redirect_to returns, with no implicit render (redirecting.rb:150-164)", async () => {
    for (const [action, status, location] of [
      ["index", 302, "http://test.host/rfcs?status=draft"],
      ["back", 303, "http://test.host/rfcs"],
    ] as const) {
      const controller = new UnawaitedRedirectController();
      const request = new Request({
        REQUEST_METHOD: "GET",
        PATH_INFO: "/",
        HTTP_HOST: "test.host",
        "rack.url_scheme": "http",
        "rack.input": new StringIO(""),
      });
      await controller.dispatch(action, request, await Base.makeResponseBang(request));
      expect(controller.performedOnReturn).toBe(true);
      expect(controller.defaultRender).not.toHaveBeenCalled();
      expect(controller.response.status).toBe(status);
      expect(controller.response.location).toBe(location);
      expect(controller.redirected).toBe(status);
    }
  });

  it("raises in the action, with no implicit render (redirecting.rb:151)", async () => {
    const controller = new UnawaitedRedirectController();
    const request = new Request({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      HTTP_HOST: "test.host",
      "rack.url_scheme": "http",
      "rack.input": new StringIO(""),
    });
    await expect(
      controller.dispatch("toNil", request, await Base.makeResponseBang(request)),
    ).rejects.toThrow("Cannot redirect to nil!");
    expect(controller.redirected).toBeUndefined();
    expect(controller.defaultRender).not.toHaveBeenCalled();
  });

  it("leaves response_body nil when the response write raises (metal.rb:237-238)", async () => {
    const controller = new UnawaitedRedirectController();
    const request = new Request({ REQUEST_METHOD: "GET", PATH_INFO: "/" });
    controller.response = await Base.makeResponseBang(request);
    const error = new Error("client disconnected");
    controller["_responseBody"] = null;
    controller.response.setBody = () => Promise.reject(error);
    await expect(controller.setResponseBody("x")).rejects.toBe(error);
    expect(controller.responseBody).toBeNull();
  });
});
