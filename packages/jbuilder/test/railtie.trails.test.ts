import { ActionController } from "@blazetrails/actionpack";
import { Rendering } from "@blazetrails/actionview";
import { Logger, TopLevel } from "@blazetrails/activesupport";
import { FixtureResolver } from "@blazetrails/actionview/testing/resolvers.js";
import { MockRequest, type RackApp } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";

import "../../actionview/test/support/setup-compile-template.js";
import "../lib/jbuilder.js";

describe("Railtie", () => {
  it("loads with the application, with no import of its own file", async () => {
    const { Application } = await import("@blazetrails/trailties");
    const app = class extends Application {
      static {
        Application.register(this);
        this.config.eagerLoad = false;
        this.config.logger = new Logger(null);
        this.config.cacheStore = "null-store";
      }
    };
    const loaded = () => app.instance().initializers.map((initializer) => initializer.name);

    expect(TopLevel.Trails).toBeDefined();
    await app.instance().initializeBang();
    expect(loaded()).toContain("jbuilder");

    class PostsController extends ActionController.API {
      index(): void {}
      raw(): unknown {
        return this.render({ json: { a: 1 } });
      }
    }
    expect(isModuleIncluded(PostsController, Rendering)).toBe(true);
    (PostsController as unknown as { prependViewPath(path: unknown): void }).prependViewPath(
      new FixtureResolver({ "posts/index.json.jbuilder": 'await json.title("hi");\n' }),
    );

    const body = async (action: string): Promise<[string | null, string]> => {
      const env = MockRequest.envFor("/posts", { HTTP_ACCEPT: "application/json" });
      const [, headers, chunks] = await (PostsController.action(action) as RackApp)(env);
      let text = "";
      for await (const chunk of chunks as AsyncIterable<string>) text += String(chunk);
      return [String(hashAref(headers, "content-type")), text];
    };
    expect(await body("index")).toEqual(["application/json; charset=utf-8", '{"title":"hi"}']);
    expect(await body("raw")).toEqual(["application/json; charset=utf-8", '{"a":1}']);
  });
});
