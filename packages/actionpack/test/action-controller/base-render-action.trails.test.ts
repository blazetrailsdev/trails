import { beforeAll, describe, expect, it } from "vitest";

import { Rendering as ActionViewRendering } from "@blazetrails/actionview";
import { FixtureResolver } from "@blazetrails/actionview/testing/resolvers";

import { Base } from "../../lib/action-controller/base.js";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Rendering as AbstractControllerRendering } from "../../lib/abstract-controller/rendering.js";
import { Request } from "../../lib/action-dispatch/http/request.js";
import { Response } from "../../lib/action-dispatch/http/response.js";

class BasicController extends Base {
  async helloWorldAsString(): Promise<void> {
    await this.render("hello_world");
  }

  async helloWorldAsStringWithOptions(): Promise<void> {
    await this.render("hello_world", { status: 404 });
  }

  async helloWorldAsTemplatePath(): Promise<void> {
    await this.render("basic/hello-world");
  }
}

async function dispatch(c: Base, action: string): Promise<Base> {
  const env = { REQUEST_METHOD: "GET", PATH_INFO: "/", HTTP_HOST: "localhost" };
  await c.dispatch(action, new Request(env), await Response.new());
  return c;
}

beforeAll(() => {
  BasicController.prependViewPath(
    new FixtureResolver({ "basic/hello-world.html.tse": "Hello world!" }),
  );
});

describe("ActionView::Rendering reaches ActionController::Base as an included module", () => {
  it("links ActionView::Rendering above AbstractController::Rendering, per base.rb:222-266", () => {
    const proto = BasicController.prototype as unknown as Record<string, unknown>;
    expect(ActionViewRendering._normalizeArgs).toBe(proto["_normalizeArgs"]);
    expect(
      rbCallSuper(new BasicController(), ActionViewRendering._normalizeArgs, "x", { layout: "y" }),
    ).toEqual({ layout: "y" });
    expect(AbstractControllerRendering.instanceMethod("_normalizeArgs")?.value).not.toBe(
      proto["_normalizeArgs"],
    );
  });

  it("_process_format calls super into AbstractController::Rendering#_process_format", () => {
    const calls: unknown[] = [];
    class Recording {
      lookupContext = { formats: [] as string[] };
      _processFormat(format: unknown): void {
        calls.push(format);
      }
    }
    class Including extends Recording {}
    include(Including, ActionViewRendering);
    const c = new Including() as Including & { _processFormat(format: unknown): void };
    const format = { toSym: () => ":json", toString: () => "json" };
    c._processFormat(format);
    expect(calls).toEqual([format]);
    expect(c.lookupContext.formats).toEqual([":json"]);
  });
});

describe("RenderAction::RenderActionTest", () => {
  it("rendering an action using '<action>'", async () => {
    const c = await dispatch(new BasicController(), "helloWorldAsString");
    expect(c.response.body).toBe("Hello world!");
    expect(c.response.status).toBe(200);
  });

  it("rendering an action using '<action>' and options", async () => {
    const c = await dispatch(new BasicController(), "helloWorldAsStringWithOptions");
    expect(c.response.body).toBe("Hello world!");
    expect(c.response.status).toBe(404);
  });

  it("render with a slash renders a template, per rendering.rb:161-163", async () => {
    const c = await dispatch(new BasicController(), "helloWorldAsTemplatePath");
    expect(c.response.body).toBe("Hello world!");
  });
});
