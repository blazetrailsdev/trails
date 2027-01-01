import {
  Lint,
  MockRequest,
  type MockResponse,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { File } from "@blazetrails/ruby-compat/file";
import { afterEach, describe, expect, it } from "vitest";
import { StaticCache, type StaticCacheOptions } from "../lib/contrib/static-cache.js";

class DummyApp {
  async call(_env: RackEnv): Promise<RackResponse> {
    return [200, {}, ["Hello World"]];
  }
}

describe("Rack::StaticCache", () => {
  function staticRoot(): string {
    return File.expandPath(import.meta.dirname);
  }

  function request(options: StaticCacheOptions): MockRequest {
    return new MockRequest(buildMiddleware(options));
  }

  function buildMiddleware(options: StaticCacheOptions): Lint {
    options = { root: staticRoot(), ...options };
    return new Lint(new StaticCache(new DummyApp() as never, options));
  }

  const testCase = {};
  afterEach(() => travelBack.call(testCase));

  describe("with a default app request", () => {
    function getRequest(path: string): Promise<MockResponse> {
      return request({ urls: ["/statics"] }).get(path);
    }

    it("should serve the request successfully", async () => {
      expect((await getRequest("/statics/test")).isOk).toBe(true);
    });

    it("should serve the correct file contents", async () => {
      expect((await getRequest("/statics/test")).body).toMatch(/rubyrack/);
    });

    it("should serve the correct file contents for a file with an extension", async () => {
      expect((await getRequest("/statics/test.html")).body).toMatch(/extensions rule!/);
    });

    it("should set a long Cache-Control max-age", async () => {
      expect((await getRequest("/statics/test")).headers["cache-control"]).toBe(
        "max-age=31536000, public",
      );
    });

    it("should set a long-distant Expires header", async () => {
      travelTo.call(testCase, Time.utc(2020, 3, 28, 23, 51));
      const nextYear = Time.now().year + 1;
      expect((await getRequest("/statics/test")).headers["expires"]).toMatch(
        new RegExp(
          "[A-Z][a-z]{2}[,][\\s][0-9]{2}[\\s][A-Z][a-z]{2}[\\s]" +
            `${nextYear}` +
            "[\\s][0-9]{2}[:][0-9]{2}[:][0-9]{2} GMT$",
        ),
      );
    });

    it("should set Expires header based on current UTC time", async () => {
      travelTo.call(testCase, Time.utc(2020, 3, 28, 23, 51));
      expect((await getRequest("/statics/test")).headers["expires"]).toMatch(
        "Sun, 28 Mar 2021 23:51:00 GMT",
      );
    });

    it("should not cache expiration date between requests", async () => {
      const middleware = buildMiddleware({ urls: ["/statics"] });

      travelTo.call(testCase, Time.utc(2020, 3, 28, 23, 41));
      let r = new MockRequest(middleware);
      expect((await r.get("/statics/test")).headers["expires"]).toBe(
        "Sun, 28 Mar 2021 23:41:00 GMT",
      );
      travelBack.call(testCase);

      travelTo.call(testCase, Time.utc(2020, 3, 28, 23, 51));
      r = new MockRequest(middleware);
      expect((await r.get("/statics/test")).headers["expires"]).toBe(
        "Sun, 28 Mar 2021 23:51:00 GMT",
      );
    });

    it("should set Date header with current GMT time", async () => {
      travelTo.call(testCase, Time.utc(2020, 3, 28, 22, 51));
      expect((await getRequest("/statics/test")).headers["date"]).toBe(
        "Sat, 28 Mar 2020 22:51:00 GMT",
      );
    });

    it("should return 404s if url root is known but it can't find the file", async () => {
      expect((await getRequest("/statics/non-existent")).isNotFound).toBe(true);
    });

    it("should call down the chain if url root is not known", async () => {
      const res = await getRequest("/something/else");
      expect(res.isOk).toBe(true);
      expect(res.body).toBe("Hello World");
    });

    it("should serve files if requested with version number", async () => {
      const res = await getRequest("/statics/test-0.0.1");
      expect(res.isOk).toBe(true);
    });

    it("should serve the correct file contents for a file with an extension requested with a version", async () => {
      expect((await getRequest("/statics/test-0.0.1.html")).body).toMatch(/extensions rule!/);
    });
  });

  describe("with a custom version number regex", () => {
    function getRequest(path: string): Promise<MockResponse> {
      return request({ urls: ["/statics"], versionRegex: /-[0-9a-f]{8}/ }).get(path);
    }

    it("should handle requests with the custom regex", async () => {
      expect((await getRequest("/statics/test-deadbeef")).isOk).toBe(true);
    });

    it("should handle extensioned requests for the custom regex", async () => {
      expect((await getRequest("/statics/test-deadbeef.html")).body).toMatch(/extensions rule!/);
    });

    it("should not handle requests for the default version regex", async () => {
      expect((await getRequest("/statics/test-0.0.1")).isOk).toBe(false);
    });
  });

  describe("with custom cache duration", () => {
    function getRequest(path: string): Promise<MockResponse> {
      return request({ urls: ["/statics"], duration: 2 }).get(path);
    }

    it("should change cache duration", async () => {
      travelTo.call(testCase, Time.utc(2020, 3, 28, 23, 51));
      const nextNextYear = Time.now().year + 2;
      expect((await getRequest("/statics/test")).headers["expires"]).toMatch(
        new RegExp(`${nextNextYear}`),
      );
    });
  });

  describe("with partial-year cache duration", () => {
    function getRequest(path: string): Promise<MockResponse> {
      return request({ urls: ["/statics"], duration: 1.0 / 52 }).get(path);
    }

    it("should round max-age if duration is part of a year", async () => {
      expect((await getRequest("/statics/test")).headers["cache-control"]).toBe(
        "max-age=606461, public",
      );
    });
  });

  describe("with versioning disabled", () => {
    function getRequest(path: string): Promise<MockResponse> {
      return request({ urls: ["/statics"], versioning: false }).get(path);
    }

    it("should return 404s if requested with version number", async () => {
      expect((await getRequest("/statics/test-0.0.1")).isNotFound).toBe(true);
    });
  });

  describe("with * suffix on directory name", () => {
    function getRequest(path: string): Promise<MockResponse> {
      return request({ urls: ["/statics*"] }).get(path);
    }

    it("should serve files OK", async () => {
      expect((await getRequest("/statics/test")).isOk).toBe(true);
    });

    it("should serve the content", async () => {
      expect((await getRequest("/statics/test")).body).toMatch(/rubyrack/);
    });

    it("should not set a max-age", async () => {
      expect((await getRequest("/statics/test")).headers["cache-control"]).toBeUndefined();
    });

    it("should not set an Expires header", async () => {
      expect((await getRequest("/statics/test")).headers["expires"]).toBeUndefined();
    });
  });
});
