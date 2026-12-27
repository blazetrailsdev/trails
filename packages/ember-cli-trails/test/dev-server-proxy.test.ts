import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it, vi } from "vitest";
import type { App } from "@blazetrails/ember-cli-trails/app";
import { DevServerProxy } from "@blazetrails/ember-cli-trails/dev-server-proxy";
import { MockRequest, type RackEnv } from "@blazetrails/rack";

describe("EmberCli::DevServerProxy", () => {
  describe("#call", () => {
    it("forwards the request path and query string to the development server", async () => {
      const devServer = buildDevServer();
      const proxy = buildProxy(devServer);

      await proxy.call(rackEnv("/assets/logo.png", { query: "v=1" }));

      expect(devServer.get).toHaveBeenCalledWith("/assets/logo.png?v=1", {
        "accept-encoding": "identity",
      });
    });

    it("requests the root when mounted without a nested path", async () => {
      const devServer = buildDevServer();
      const proxy = buildProxy(devServer);

      await proxy.call(rackEnv(""));

      expect(devServer.get).toHaveBeenCalledWith("/", { "accept-encoding": "identity" });
    });

    it("returns the development server's status, headers, and body", async () => {
      const devServer = buildDevServer({
        body: "png-bytes",
        headers: { "content-type": "image/png" },
      });
      const proxy = buildProxy(devServer);

      const [status, headers, body] = await proxy.call(rackEnv("/assets/logo.png"));

      expect(status).toBe(200);
      expect(headers).toMatchObject({
        "content-type": "image/png",
        "content-length": "9",
      });
      expect(body).toEqual(["png-bytes"]);
    });

    it("returns the development server's error responses", async () => {
      const devServer = buildDevServer({ code: "404", body: "Not Found" });
      const proxy = buildProxy(devServer);

      const [status, , body] = await proxy.call(rackEnv("/missing.png"));

      expect(status).toBe(404);
      expect(body).toEqual(["Not Found"]);
    });

    it("drops hop-by-hop headers", async () => {
      const devServer = buildDevServer({
        headers: {
          "content-type": "text/css",
          connection: "keep-alive",
          "transfer-encoding": "chunked",
          "content-encoding": "gzip",
        },
      });
      const proxy = buildProxy(devServer);

      const [, headers] = await proxy.call(rackEnv("/app.css"));

      expect(headers).toMatchObject({ "content-type": "text/css" });
      expect(Object.keys(headers)).not.toInclude(
        "connection",
        "transfer-encoding",
        "content-encoding",
      );
    });

    it("keeps the development server's `content-length` when it sends one", async () => {
      const devServer = buildDevServer({
        body: "",
        headers: { "content-length": "23905" },
      });
      const proxy = buildProxy(devServer);

      const [, headers] = await proxy.call(rackEnv("/assets/logo.png", { method: "HEAD" }));

      expect(headers).toMatchObject({ "content-length": "23905" });
    });

    it("sends `HEAD` and `OPTIONS` requests with their own verbs", async () => {
      const devServer = buildDevServer();
      const proxy = buildProxy(devServer);

      await proxy.call(rackEnv("/app.css", { method: "HEAD" }));
      await proxy.call(rackEnv("/app.css", { method: "OPTIONS" }));

      expect(devServer.head).toHaveBeenCalledOnce();
      expect(devServer.optionsRequest).toHaveBeenCalledOnce();
      expect(devServer.get).not.toHaveBeenCalled();
    });

    it("responds with `405 Method Not Allowed` to other verbs", async () => {
      const devServer = buildDevServer();
      const proxy = buildProxy(devServer);

      const [status, headers] = await proxy.call(rackEnv("/app.css", { method: "POST" }));

      expect(status).toBe(405);
      expect(headers).toMatchObject({ allow: "GET, HEAD, OPTIONS" });
      expect(devServer.get).not.toHaveBeenCalled();
    });
  });

  interface ResponseOptions {
    code?: string;
    body?: string;
    headers?: Record<string, string>;
  }

  function buildProxy(devServer: ReturnType<typeof buildDevServer>): DevServerProxy {
    return new DevServerProxy({ devServer: () => devServer } as unknown as App);
  }

  function buildDevServer({ code = "200", body = "", headers = {} }: ResponseOptions = {}) {
    const response = buildResponse({ code, body, headers });

    return {
      get: vi.fn(async () => response),
      head: vi.fn(async () => response),
      optionsRequest: vi.fn(async () => response),
    };
  }

  function buildResponse({ code, body, headers }: Required<ResponseOptions>) {
    return {
      code,
      body,
      eachHeader(block: (name: string, value: string) => void): void {
        for (const [name, value] of Object.entries(headers)) block(name, value);
      },
    };
  }

  function rackEnv(path: string, { method = "GET", query = "" } = {}): RackEnv {
    return {
      ...MockRequest.envFor(`http://example.com/mounted${path}`),
      REQUEST_METHOD: method,
      SCRIPT_NAME: "/mounted",
      PATH_INFO: path,
      QUERY_STRING: query,
    };
  }
});
