import { Lint, MockRequest, type RackApp } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { describe, expect, it } from "vitest";
import { Evil } from "../lib/contrib/evil.js";
import { toA } from "./support/to-a.js";

describe("Rack::Evil", () => {
  const app: RackApp = async (_env) => {
    const template = (): string =>
      `${kernelThrow(":response", [404, { "content-type": "text/html" }, ["Never know where it comes from"]])}`;
    return [200, { "content-type": "text/plain" }, [template()]];
  };

  const env = MockRequest.envFor("", {});

  it("should enable the app to return the response from anywhere", async () => {
    const [status, headers, body] = await new Lint(new Evil(app)).call(env);

    expect(status).toBe(404);
    expect(hashAref(headers, "content-type")).toBe("text/html");
    expect(await toA(body)).toEqual(["Never know where it comes from"]);
  });
});
