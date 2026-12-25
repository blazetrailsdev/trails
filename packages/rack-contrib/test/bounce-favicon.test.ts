import { Builder, Lint, MockRequest } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { BounceFavicon } from "../lib/contrib/bounce-favicon.js";

describe("Rack::BounceFavicon", () => {
  const app = new Lint(
    new Builder(null, {}, (b) => {
      b.use(BounceFavicon);
      b.run(async (_env) => [200, {}, []]);
    }),
  );

  it("does nothing when requesting paths other than the favicon", async () => {
    const response = await new MockRequest(app).get("/");
    expect(response.status).toBe(200);
  });

  it("gives a 404 when requesting the favicon", async () => {
    const response = await new MockRequest(app).get("/favicon.ico");
    expect(response.status).toBe(404);
  });
});
