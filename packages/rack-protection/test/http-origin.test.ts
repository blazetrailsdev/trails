import type { RackEnv } from "@blazetrails/rack";
import { beforeEach, describe, expect, it } from "vitest";

import { HttpOrigin } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::HttpOrigin", () => {
  const describedClass = HttpOrigin;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  const send = (method: string, uri: string, params: unknown = {}, env: RackEnv = {}) =>
    h[method.toLowerCase() as "get" | "head" | "post" | "put" | "delete"](uri, params, env);

  beforeEach(() => {
    h.mockApp(null, {}, (builder) => {
      builder.use(HttpOrigin);
      builder.run(DummyApp);
    });
  });

  for (const method of ["GET", "HEAD", "POST", "PUT", "DELETE"]) {
    it(`accepts ${method} requests with no Origin`, async () => {
      expect((await send(method, "/")).isOk).toBeTruthy();
    });
  }

  for (const method of ["GET", "HEAD"]) {
    it(`accepts ${method} requests with non-permitted Origin`, async () => {
      expect(
        (await send(method, "/", {}, { HTTP_ORIGIN: "http://malicious.com" })).isOk,
      ).toBeTruthy();
    });
  }

  for (const method of ["GET", "HEAD", "POST", "PUT", "DELETE"]) {
    it(`accepts ${method} requests when allow_if is true`, async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(HttpOrigin, { allowIf: (env: RackEnv) => "HTTP_ORIGIN" in env });
        builder.run(DummyApp);
      });
      expect(
        (await send(method, "/", {}, { HTTP_ORIGIN: "http://any.domain.com" })).isOk,
      ).toBeTruthy();
    });
  }

  for (const method of ["POST", "PUT", "DELETE"]) {
    it(`denies ${method} requests with non-permitted Origin`, async () => {
      expect(
        (await send(method, "/", {}, { HTTP_ORIGIN: "http://malicious.com" })).isOk,
      ).toBeFalsy();
    });

    it(`accepts ${method} requests with permitted Origin`, async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(HttpOrigin, { permittedOrigins: ["http://www.friend.com"] });
        builder.run(DummyApp);
      });
      expect(
        (await send(method, "/", {}, { HTTP_ORIGIN: "http://www.friend.com" })).isOk,
      ).toBeTruthy();
    });
  }
});
