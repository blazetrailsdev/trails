import { Lint, MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { beforeEach, describe, expect, it } from "vitest";
import { LazyConditionalGet } from "../lib/contrib/lazy-conditional-get.js";

const lazyConditionalGetCache: Record<string, string> = {};

describe("Rack::LazyConditionalGet", () => {
  function globalLastModified(): string {
    return lazyConditionalGetCache[LazyConditionalGet.KEY];
  }

  function setGlobalLastModified(val: string): void {
    lazyConditionalGetCache[LazyConditionalGet.KEY] = val;
  }

  let responseWithLastModified: boolean;
  let rackLazyConditionalGet: string;
  let requestMethod: string;
  let requestWithCurrentDate: boolean;
  let coreApp: RackApp;
  let myapp: Lint;

  const responseHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      "content-type": "text/plain",
      "rack-lazy-conditional-get": rackLazyConditionalGet,
    };
    if (responseWithLastModified) {
      headers["last-modified"] = (Time.now().minus(3600) as Time).httpdate();
    }
    return headers;
  };

  const env = (): RackEnv => {
    const headers: Record<string, string> = { REQUEST_METHOD: requestMethod };
    if (requestWithCurrentDate) headers["HTTP_IF_MODIFIED_SINCE"] = globalLastModified();
    return MockRequest.envFor("/", headers);
  };

  beforeEach(() => {
    responseWithLastModified = false;
    rackLazyConditionalGet = "yes";
    requestMethod = "GET";
    requestWithCurrentDate = false;
    coreApp = async (_env) => [200, responseHeaders(), ["data"]];
    myapp = new Lint(new LazyConditionalGet((env) => coreApp(env), lazyConditionalGetCache));
  });

  describe("When the resource has rack-lazy-conditional-get", () => {
    it("Should set right headers", async () => {
      const [status, headers] = await myapp.call(env());
      expect(status).toBe(200);
      expect(hashAref(headers, "rack-lazy-conditional-get")).toBe("yes");
      expect(hashAref(headers, "last-modified")).toBe(globalLastModified());
    });

    describe("When the resource already has a last-modified header", () => {
      beforeEach(() => {
        responseWithLastModified = true;
      });

      it("Does not update last-modified with the global one", async () => {
        const [status, headers] = await myapp.call(env());
        expect(status).toBe(200);
        expect(hashAref(headers, "rack-lazy-conditional-get")).toBe("yes");
        expect(hashAref(headers, "last-modified")).not.toBe(globalLastModified());
      });
    });

    describe("When loading a resource for the second time", () => {
      beforeEach(() => {
        coreApp = async (_env) => {
          throw new RuntimeError("unhandled exception");
        };
        requestWithCurrentDate = true;
      });

      it("Should not render resource the second time", async () => {
        const [status] = await myapp.call(env());
        expect(status).toBe(304);
      });
    });
  });

  describe("When a request is potentially changing data", () => {
    beforeEach(() => {
      requestMethod = "POST";
    });

    it("Updates the global_last_modified", async () => {
      setGlobalLastModified((Time.now().minus(3600) as Time).httpdate());
      const stamp = globalLastModified();
      await myapp.call(env());
      expect(globalLastModified()).not.toBe(stamp);
    });

    describe("When the skip header is returned", () => {
      beforeEach(() => {
        rackLazyConditionalGet = "skip";
      });

      it("Does not update the global_last_modified", async () => {
        setGlobalLastModified((Time.now().minus(3600) as Time).httpdate());
        const stamp = globalLastModified();
        const [, headers] = await myapp.call(env());
        expect(hashAref(headers, "rack-lazy-conditional-get")).toBe("skip");
        expect(globalLastModified()).toBe(stamp);
      });
    });
  });

  describe("When the ressource does not have rack-lazy-conditional-get", () => {
    beforeEach(() => {
      rackLazyConditionalGet = "no";
    });

    it("Should set right headers", async () => {
      const [status, headers] = await myapp.call(env());

      expect(status).toBe(200);
      expect(hashAref(headers, "rack-lazy-conditional-get")).toBe("no");
      expect(hashAref(headers, "last-modified")).toBeNull();
    });
  });
});
