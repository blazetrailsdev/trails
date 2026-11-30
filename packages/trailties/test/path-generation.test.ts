import { afterEach, describe, expect, it } from "vitest";
import { ActionController, ActionDispatch } from "@blazetrails/actionpack";
import { Logger } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import type { RackEnv } from "@blazetrails/rack";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

type Controller = { blogsPath(): string };

class TestSet extends ActionDispatch.Routing.RouteSet {
  static Request = class Request extends DelegateClass(ActionDispatch.Request) {
    private urlHelpers: object;
    private block: (c: unknown) => void;

    constructor(target: unknown, urlHelpers: object, block: (c: unknown) => void) {
      super(target);
      this.urlHelpers = urlHelpers;
      this.block = block;
    }

    controllerClass(): unknown {
      const urlHelpers = this.urlHelpers;
      const block = this.block;
      const klass = class extends ActionController.Base {
        async process(_name: string): Promise<unknown> {
          return block(this);
        }
        toA(): unknown {
          return [200, {}, []];
        }
      };
      include(klass, urlHelpers);
      return klass;
    }
  };

  private block: (c: unknown) => void;

  constructor(block: (c: unknown) => void) {
    super();
    this.block = block;
  }

  makeRequest(env: RackEnv): ActionDispatch.Request {
    return new TestSet.Request(super.makeRequest(env), this.urlHelpers(), this.block);
  }
}

describe("PathGenerationTest", () => {
  let app: typeof Application & { instance(): { controller: Controller } };

  async function sendRequest(
    uriOrHost: URL,
    method: string,
    path: string | null,
    scriptName: string | null = null,
  ): Promise<unknown[]> {
    let host: string | undefined;
    if (!path) host = uriOrHost.host;
    path ||= uriOrHost.pathname;

    const params: RackEnv = { PATH_INFO: path, REQUEST_METHOD: method, HTTP_HOST: host };

    if (scriptName) params["SCRIPT_NAME"] = scriptName;

    const [status, headers, body] = (await app.call(params)) as [
      number,
      unknown,
      Iterable<unknown> & { close?(): void },
    ];
    const newBody: unknown[] = [];
    for (const part of body) newBody.push(part);
    body.close?.();
    return [status, headers, newBody];
  }

  afterEach(() => {
    Trails.application = null;
    Application.appClass = null;
  });

  it("original script name", async () => {
    const originalLogger = Trails.logger;
    Trails.logger = new Logger(null);
    try {
      app = class ScriptNameTestApp extends Application {
        controller: Controller | undefined;

        constructor() {
          super();
          // eslint-disable-next-line @typescript-eslint/no-this-alias
          const app = this;
          this._routes = new TestSet((c) => {
            app.controller = c as Controller;
          });
          this.config.secretKeyBase = "foo";
        }

        app(): ReturnType<Application["routes"]> {
          return this.routes();
        }
      } as unknown as typeof app;

      app.routes().draw(function () {
        this.resource("blogs");
      });

      const url = new URL("http://example.org/blogs");

      await sendRequest(url, "GET", null, "/FOO");
      expect(app.instance().controller.blogsPath()).toBe("/FOO/blogs");

      await sendRequest(url, "GET", null);
      expect(app.instance().controller.blogsPath()).toBe("/blogs");
    } finally {
      Trails.logger = originalLogger;
    }
  });
});
