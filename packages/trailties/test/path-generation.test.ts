import { afterEach, describe, expect, it } from "vitest";
import { ActionController, ActionDispatch } from "@blazetrails/actionpack";
import { Logger } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

type Controller = { blogsPath(): string };
type AdRequest = InstanceType<typeof ActionDispatch.Request>;
type App = {
  routes(): ReturnType<Application["routes"]>;
  instance(): { controller: Controller };
  call(env: RackEnv): Promise<unknown>;
};

class TestSet extends ActionDispatch.Routing.RouteSet {
  static Request = class Request extends DelegateClass(ActionDispatch.Request) {
    private _urlHelpers: object;
    private _block: (c: unknown) => void;

    constructor(target: unknown, urlHelpers: object, block: (c: unknown) => void) {
      super(target);
      this._urlHelpers = urlHelpers;
      this._block = block;
    }

    controllerClass(): ReturnType<AdRequest["controllerClass"]> {
      const urlHelpers = this._urlHelpers;
      const block = this._block;
      const klass = class extends ActionController.Base {
        async process(_name: string): Promise<unknown> {
          return block(this);
        }
        toA(): RackResponse {
          return [200, {}, []];
        }
      };
      include(klass, urlHelpers);
      return klass;
    }
  };

  private _block: (c: unknown) => void;

  constructor(block: (c: unknown) => void) {
    super();
    this._block = block;
  }

  makeRequest(env: RackEnv): AdRequest {
    return new TestSet.Request(super.makeRequest(env), this.urlHelpers(), this._block);
  }
}

describe("PathGenerationTest", () => {
  let app: App;

  async function sendRequest(
    uriOrHost: URL,
    method: string,
    path: string | null,
    scriptName: string | null = null,
  ): Promise<unknown[]> {
    let host: string | undefined;
    if (path == null) host = uriOrHost.host;
    path ??= uriOrHost.pathname;

    const params: RackEnv = { PATH_INFO: path, REQUEST_METHOD: method, HTTP_HOST: host };

    if (scriptName != null) params["SCRIPT_NAME"] = scriptName;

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
          this._routes = new TestSet((c) => {
            this.controller = c as Controller;
          });
          this.config.secretKeyBase = "foo";
        }

        app(): ReturnType<Application["routes"]> {
          return this.routes();
        }
      } as unknown as App;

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
