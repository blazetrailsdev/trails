import { Lint, MockRequest, type RackApp } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { LighttpdScriptNameFix } from "../lib/contrib/lighttpd-script-name-fix.js";

describe("Rack::LighttpdScriptNameFix", () => {
  it("corrects SCRIPT_NAME and PATH_INFO set by lighttpd ", async () => {
    const env = MockRequest.envFor("", {
      PATH_INFO: "/foo/bar/baz",
      SCRIPT_NAME: "/hello",
    });
    const app: RackApp = async (_env) => [200, { "content-type": "text/plain" }, ["Hello, World!"]];
    await new Lint(new LighttpdScriptNameFix(app)).call(env);
    expect(env["SCRIPT_NAME"] === "").toBe(true);
    expect(env["PATH_INFO"]).toBe("/hello/foo/bar/baz");
  });
});
