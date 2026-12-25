import { Builder, ContentLength, Lint, MockRequest, type RackEnv } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { Config } from "../lib/contrib/config.js";

describe("Rack::Config", () => {
  it("should accept a block that modifies the environment", async () => {
    const app = new Builder(null, {}, (b) => {
      b.use(Lint);
      b.use(ContentLength);
      b.use(Config, (env: RackEnv) => {
        env["greeting"] = "hello";
      });
      b.run(async (env) => [
        200,
        { "content-type": "text/plain" },
        [(env["greeting"] as string | undefined) ?? ""],
      ]);
    });
    const response = await new MockRequest(app).get("/");
    expect(response.body).toBe("hello");
  });
});
