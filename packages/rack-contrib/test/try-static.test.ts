import { Lint, MockRequest, type StaticOptions } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { describe, expect, it } from "vitest";
import { TryStatic } from "../lib/contrib/try-static.js";

type Options = StaticOptions & { try?: string[] };

function buildOptions(opts: Options): Options {
  return {
    urls: ["/"],
    root: File.expandPath(import.meta.dirname),
    ...opts,
  };
}

function request(options: Options = {}): MockRequest {
  return new MockRequest(new Lint(new TryStatic(async (_) => [200, {}, ["Hello World"]], options)));
}

describe("Rack::TryStatic", () => {
  describe("when file cannot be found", () => {
    it("should call call app", async () => {
      const res = await request(buildOptions({ try: ["html"] })).get("/statics");
      expect(res.isOk).toBe(true);
      expect(res.body).toBe("Hello World");
    });
  });

  describe("when file can be found", () => {
    it("should serve first found", async () => {
      const res = await request(buildOptions({ try: [".html", "/index.html", "/index.htm"] })).get(
        "/statics",
      );
      expect(res.isOk).toBe(true);
      expect(res.body.trim()).toBe("index.html");
    });
  });

  describe("when path_info maps directly to file", () => {
    it("should serve existing", async () => {
      const res = await request(buildOptions({ try: ["/index.html"] })).get(
        "/statics/existing.html",
      );
      expect(res.isOk).toBe(true);
      expect(res.body.trim()).toBe("existing.html");
    });
  });

  describe("when sharing options", () => {
    it("should not mutate given options", async () => {
      const orgOptions = buildOptions({ try: ["/index.html"] });
      const givenOptions = { ...orgOptions };
      expect((await request(givenOptions).get("/statics")).isOk).toBe(true);
      expect((await request(givenOptions).get("/statics")).isOk).toBe(true);
      expect(givenOptions).toEqual(orgOptions);
    });
  });
});
