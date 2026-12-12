import { describe, it, expect } from "vitest";
import { Metal } from "../../../lib/action-controller/metal.js";
import { Head } from "../../../lib/action-controller/metal/head.js";
import { include } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { Parameters } from "../../../lib/action-controller/metal/strong-parameters.js";
import { htmlSafe } from "@blazetrails/activesupport";

function makeRequest(): Request {
  return new Request({ REQUEST_METHOD: "GET", PATH_INFO: "/", HTTP_HOST: "localhost" });
}

async function makeResponse(): Promise<Response> {
  return await Response.new();
}

describe("Metal#params", () => {
  it("params memoizes request.parameters on first read", () => {
    const c = new (class extends Metal {})();
    const req = makeRequest();
    req.setHeader("action_dispatch.request.parameters", { id: "1" });
    c.setRequestBang(req);
    const first = c.params;
    req.setHeader("action_dispatch.request.parameters", { id: "2" });
    expect(c.params).toBe(first);
    expect(first).toEqual({ id: "1" });
  });

  it("params assigned before dispatch survive it", async () => {
    class TestController extends Metal {
      receivedParams: any;
      async index() {
        this.receivedParams = this.params;
      }
    }
    const req = makeRequest();
    req.setHeader("action_dispatch.request.parameters", { id: "42" });
    const c = new TestController();
    const assigned = new Parameters({ id: "7" });
    c.params = assigned;
    await c.dispatch("index", req, await makeResponse());
    expect(c.receivedParams).toBe(assigned);
  });
});

describe("Metal#response_body=", () => {
  it("takes the String arm for an html-safe SafeBuffer, as Ruby's is_a?(String) does", async () => {
    const c = new (class extends Metal {})();
    await c.setResponseBang(await makeResponse());
    await c.setResponseBody(htmlSafe("<p>hi</p>"));
    expect(c.response.body).toBe("<p>hi</p>");
  });
});

describe("Metal#response_body= / #status=", () => {
  it("joins an Array body", async () => {
    const c = new (class extends Metal {})();
    await c.setResponseBang(await makeResponse());
    await c.setResponseBody(["a", "b"]);
    expect(c.response.body).toBe("ab");
  });

  it("a nil body resets the response's", async () => {
    const c = new (class extends Metal {})();
    await c.setResponseBang(await makeResponse());
    await c.setResponseBody("hi");
    await c.setResponseBody(null);
    expect(c.response.body).toBe("");
  });

  it("status= and head raise on an unknown status symbol", async () => {
    const klass = class extends Metal {};
    include(klass, Head);
    const c = new klass() as Metal & Included<typeof Head>;
    await c.setResponseBang(await makeResponse());
    expect(() => {
      c.status = ":bogus";
    }).toThrow("Unrecognized status code :bogus");
    await expect(c.head(":bogus")).rejects.toThrow("Unrecognized status code :bogus");
  });
});

describe("Metal#dispatch", () => {
  it("seats the controller on the request's action_controller.instance", async () => {
    class TestController extends Metal {
      async index(): Promise<void> {
        await this.setResponseBody("ok");
      }
    }
    const c = new TestController();
    const req = makeRequest();
    await c.dispatch("index", req, await makeResponse());
    expect(req.controllerInstance).toBe(c);
    expect(req.env["action_controller.instance"]).toBe(c);
  });
});

describe("Metal.middlewareStack", () => {
  it("a subclass reads a copy of its superclass's stack, and writes stay local", () => {
    const middleware = (app: unknown) => app;
    class ParentController extends Metal {}
    ParentController.use(middleware);
    class ChildController extends ParentController {}
    ChildController.use(middleware);

    expect(Metal.middlewareStack.isAny()).toBe(false);
    expect(ParentController.middleware().middlewares.length).toBe(1);
    expect(ChildController.middleware().middlewares.length).toBe(2);
    expect(ChildController.middleware()).toBe(ChildController.middlewareStack);
    expect(new ChildController().middlewareStack).toBe(ChildController.middlewareStack);
    expect(ChildController.isMiddlewareStack).toBe(true);
  });
});

describe("Metal#response_code / #to_a", () => {
  it("response_code is an alias of status", async () => {
    const c = new (class extends Metal {})();
    await c.setResponseBang(await makeResponse());
    c.status = 404;
    expect(c.responseCode).toBe(404);
  });

  it("to_a is the response's Rack triple", async () => {
    class TestController extends Metal {
      async index(): Promise<void> {
        await this.setResponseBody("hi");
      }
    }
    const c = new TestController();
    const triple = await c.dispatch("index", makeRequest(), await makeResponse());
    expect(triple[0]).toBe(200);
    expect(c.toA()[0]).toBe(200);
  });
});

describe("AbstractController::Base instance readers", () => {
  class PostsController extends Metal {
    index(): void {}
    private secret(name: string): string {
      return `secret ${name}`;
    }
  }

  it("controller_path and action_methods delegate to the class", () => {
    const c = new PostsController();
    expect(c.controllerPath()).toBe(PostsController.controllerPath());
    expect(c.actionMethods()).toEqual(PostsController.actionMethods());
  });

  it("inspect carries the object id", () => {
    expect(new PostsController().inspect()).toMatch(/^#<PostsController:0x[0-9a-f]{14}>$/);
  });

  it("send_action sends the method with its arguments", () => {
    expect(new PostsController().sendAction("secret", "x")).toBe("secret x");
  });
});

describe("Parameters.alwaysPermittedParameters", () => {
  it("is shared between the class and its instances", () => {
    const original = Parameters.alwaysPermittedParameters;
    try {
      Parameters.alwaysPermittedParameters = ["controller", "action", "format"];
      expect(new Parameters({}).alwaysPermittedParameters).toEqual([
        "controller",
        "action",
        "format",
      ]);
    } finally {
      Parameters.alwaysPermittedParameters = original;
    }
  });
});

describe("Base etag seats", () => {
  it("etaggers and etag_with_template_digest are declared by their modules", async () => {
    const { Base } = await import("../../../lib/action-controller/base.js");
    class PostsController extends Base {}
    PostsController.etag(() => "mine");

    expect(Base.etaggers.length).toBe(2);
    expect(PostsController.etaggers.length).toBe(3);
    expect(Base.etagWithTemplateDigest).toBe(true);
    PostsController.etagWithTemplateDigest = false;
    expect(Base.etagWithTemplateDigest).toBe(true);
    expect(new PostsController().etagWithTemplateDigest).toBe(false);
  });
});
