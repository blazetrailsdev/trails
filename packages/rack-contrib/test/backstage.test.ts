import { Builder, Lint, MockRequest } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { describe, expect, it } from "vitest";
import { Backstage } from "../lib/contrib/backstage.js";

describe("Rack::Backstage", () => {
  it("shows maintenances page if present", async () => {
    const app = new Lint(
      new Builder(null, {}, (b) => {
        b.use(Backstage, File.join(import.meta.dirname, "Maintenance.html"));
        b.run(async (_env) => [200, { "content-type": "text/plain" }, ["Hello, World!"]]);
      }),
    );
    const response = await new MockRequest(app).get("/");
    expect(response.body).toBe("Under maintenance.");
    expect(response.status).toBe(503);
  });

  it("passes on request if page is not present", async () => {
    const app = new Lint(
      new Builder(null, {}, (b) => {
        b.use(Backstage, File.join(import.meta.dirname, "Nonsense.html"));
        b.run(async (_env) => [200, { "content-type": "text/plain" }, ["Hello, World!"]]);
      }),
    );
    const response = await new MockRequest(app).get("/");
    expect(response.body).toBe("Hello, World!");
    expect(response.status).toBe(200);
  });
});
