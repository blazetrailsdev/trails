/* eslint-disable vitest/no-conditional-expect -- mirrors the `if Rack.release < "3"` arms of the spec */
import { Lint, MockRequest, release, type RackApp, type RackEnv } from "@blazetrails/rack";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Deflect, type DeflectOptions } from "../lib/contrib/deflect.js";
import { toA } from "./support/to-a.js";

describe("Rack::Deflect", () => {
  let app: RackApp;
  let mockAddr1: string;
  let mockAddr2: string;

  beforeEach(() => {
    app = async (_env) => [200, { "content-type": "text/plain" }, ["cookies"]];
    mockAddr1 = "111.111.111.111";
    mockAddr2 = "222.222.222.222";
  });

  const testCase = {};
  afterEach(() => travelBack.call(testCase));

  function mockEnv(remoteAddr: string, path = "/"): RackEnv {
    return MockRequest.envFor(path, { REMOTE_ADDR: remoteAddr });
  }

  function mockDeflect(options: DeflectOptions = {}): Lint {
    return new Lint(new Deflect(app, options));
  }

  it("should allow regular requests to follow through", async () => {
    const app = mockDeflect();
    const [status, , body] = await app.call(mockEnv(mockAddr1));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["cookies"]);
  });

  it("should deflect requests exceeding the request threshold", async () => {
    const log = new StringIO();
    const app = mockDeflect({
      requestThreshold: 5,
      interval: 10,
      blockDuration: 10,
      log,
    });
    const env = mockEnv(mockAddr1);

    for (let i = 0; i < 5; i++) {
      const [status, , body] = await app.call(env);
      expect(status).toBe(200);
      if (release() < "3") {
        expect(await toA(body)).toEqual(["cookies"]);
      } else {
        expect(await body.toAry()).toEqual(["cookies"]);
      }
    }

    for (let i = 0; i < 10; i++) {
      const [status, , body] = await app.call(env);
      expect(status).toBe(403);
      expect(await toA(body)).toEqual([]);
    }

    expect(log.string()).toMatch(/^deflect\(\d+\/\d+\/\d+\): blocked 111.111.111.111\n/m);
  });

  it("should expire blocking", async () => {
    const log = new StringIO();
    const app = mockDeflect({
      requestThreshold: 5,
      interval: 2,
      blockDuration: 2,
      log,
    });
    const env = mockEnv(mockAddr1);

    for (let i = 0; i < 5; i++) {
      const [status, , body] = await app.call(env);
      expect(status).toBe(200);
      if (release() < "3") {
        expect(await toA(body)).toEqual(["cookies"]);
      } else {
        expect(await body.toAry()).toEqual(["cookies"]);
      }
    }

    const [status, , body] = await app.call(env);
    expect(status).toBe(403);
    expect(await toA(body)).toEqual([]);

    travel.call(testCase, 3);
    for (let i = 0; i < 5; i++) {
      const [status, , body] = await app.call(env);
      expect(status).toBe(200);
      expect(await toA(body)).toEqual(["cookies"]);
    }

    expect(log.string()).toMatch(
      /deflect.*: blocked 111\.111\.111\.111\ndeflect.*: released 111\.111\.111\.111\n/,
    );
  });

  it("should allow whitelisting of remote addresses", async () => {
    const app = mockDeflect({ whitelist: [mockAddr1], requestThreshold: 5, interval: 2 });
    const env = mockEnv(mockAddr1);

    for (let i = 0; i < 10; i++) {
      const [status, , body] = await app.call(env);
      expect(status).toBe(200);
      if (release() < "3") {
        expect(await toA(body)).toEqual(["cookies"]);
      } else {
        expect(await body.toAry()).toEqual(["cookies"]);
      }
    }
  });

  it("should allow blacklisting of remote addresses", async () => {
    const app = mockDeflect({ blacklist: [mockAddr2] });

    let [status, , body] = await app.call(mockEnv(mockAddr1));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["cookies"]);

    [status, , body] = await app.call(mockEnv(mockAddr2));
    expect(status).toBe(403);
    expect(await toA(body)).toEqual([]);
  });
});
