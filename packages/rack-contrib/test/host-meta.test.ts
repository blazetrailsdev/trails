import { Builder, ContentLength, Lint, MockRequest, type MockResponse } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { beforeEach, describe, expect, it } from "vitest";
import { HostMeta } from "../lib/contrib/host-meta.js";
import { NotFound } from "../lib/contrib/not-found.js";

describe("Rack::HostMeta", () => {
  let response: MockResponse;

  beforeEach(async () => {
    const app = new Builder(null, {}, (b) => {
      b.use(Lint);
      b.use(ContentLength);
      b.use(HostMeta, function (this: HostMeta) {
        this.link({ uri: "/robots.txt", rel: "robots" });
        this.link({ uri: "/w3c/p3p.xml", rel: "privacy", type: "application/p3p.xml" });
        this.link({
          pattern: "{uri};json_schema",
          rel: "describedby",
          type: "application/x-schema+json",
        });
      });
      b.run(new NotFound(File.join(import.meta.dirname, "404.html")) as never);
    });
    response = await new MockRequest(app).get("/host-meta");
  });

  it("should respond to /host-meta", () => {
    expect(response.status).toBe(200);
  });

  it("should respond with the correct media type", () => {
    expect(response.getHeader("Content-Type")).toBe("application/host-meta");
  });

  it("should include a Link entry for each Link item in the config block", () => {
    expect(response.body).toMatch(/Link:\s*<\/robots.txt>;.*\n/);
    expect(response.body).toMatch(/Link:\s*<\/w3c\/p3p.xml>;.*/);
  });

  it("should include a Link-Pattern entry for each Link-Pattern item in the config", () => {
    expect(response.body).toMatch(/Link-Pattern:\s*<\{uri\};json_schema>;.*/);
  });

  it("should include a rel attribute for each Link or Link-Pattern entry where specified", () => {
    expect(response.body).toMatch(/rel="robots"/);
    expect(response.body).toMatch(/rel="privacy"/);
    expect(response.body).toMatch(/rel="describedby"/);
  });

  it("should include a type attribute for each Link or Link-Pattern entry where specified", () => {
    expect(response.body).toMatch(/Link:\s*<\/w3c\/p3p.xml>;.*type.*application\/p3p.xml/);
    expect(response.body).toMatch(
      /Link-Pattern:\s*<\{uri\};json_schema>;.*type.*application\/x-schema\+json/,
    );
  });
});
