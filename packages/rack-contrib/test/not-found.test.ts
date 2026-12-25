import { Builder, Lint, MockRequest } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { describe, expect, it } from "vitest";
import { NotFound } from "../lib/contrib/not-found.js";

describe("Rack::NotFound", () => {
  it("should render the file at the given path for all requests", async () => {
    const app = new Builder(null, {}, (b) => {
      b.use(Lint);
      b.run(new NotFound(File.join(import.meta.dirname, "404.html")) as never);
    });
    const response = await new MockRequest(app).get("/");
    expect(response.body).toBe("Custom 404 page content");
    expect(response.headers["content-length"]).toBe("23");
    expect(response.headers["content-type"]).toBe("text/html");
    expect(response.status).toBe(404);
  });

  it("should render the default response body if no path specified", async () => {
    const app = new Builder(null, {}, (b) => {
      b.use(Lint);
      b.run(new NotFound() as never);
    });
    const response = await new MockRequest(app).get("/");
    expect(response.body).toBe("Not found\n");
    expect(response.headers["content-length"]).toBe("10");
    expect(response.headers["content-type"]).toBe("text/html");
    expect(response.status).toBe(404);
  });

  it("should accept an alternate content type", async () => {
    const app = new Builder(null, {}, (b) => {
      b.use(Lint);
      b.run(new NotFound(null, "text/plain") as never);
    });
    const response = await new MockRequest(app).get("/");
    expect(response.body).toBe("Not found\n");
    expect(response.headers["content-length"]).toBe("10");
    expect(response.headers["content-type"]).toBe("text/plain");
    expect(response.status).toBe(404);
  });

  it("should return correct size", async () => {
    await Tempfile.open("test", undefined, async (f: Tempfile) => {
      f.write("<!DOCTYPE html>");
      f.write("<meta charset=utf-8>");
      f.write("☃ snowman");
      f.close();
      const app = new Builder(null, {}, (b) => {
        b.use(Lint);
        b.run(new NotFound(f.path()) as never);
      });
      const response = await new MockRequest(app).get("/");
      expect(response.headers["content-length"]).toBe("46");
    });
  });
});
