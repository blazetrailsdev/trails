import {
  Headers,
  Lint,
  MockRequest,
  type MockResponse,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { RelativeRedirect } from "../lib/contrib/relative-redirect.js";

describe("Rack::RelativeRedirect", () => {
  let defPath: string;
  let defStatus: number;
  let defLocation: string;
  let defApp: RackApp;

  async function request(
    opts: {
      status?: number;
      location?: string;
      path?: string;
      headers?: Record<string, string>;
      block?: (env: RackEnv, res: RackResponse) => unknown;
    },
    block: (r: MockResponse) => void,
  ): Promise<void> {
    if (opts.status != null) defStatus = opts.status;
    if (opts.location != null) defLocation = opts.location;
    block(
      await new MockRequest(new Lint(new RelativeRedirect(defApp, opts.block))).get(
        opts.path ?? defPath,
        opts.headers ?? {},
      ),
    );
  }

  beforeEach(() => {
    defPath = "/path/to/blah";
    defStatus = 301;
    defLocation = "/redirect/to/blah";
    defApp = async (_env) => [defStatus, { Location: defLocation }, [""]];
  });

  it("should rewrite Location on all the redirect codes", async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      await request({ status }, (r) => {
        expect(r.status).toBe(status);
        expect(r.headers["location"]).toBe("http://example.org/redirect/to/blah");
      });
    }
  });

  it("should not rewrite Location on other status codes", async () => {
    for (const status of [200, 201, 300, 304, 305, 306, 404, 500]) {
      await request({ status }, (r) => {
        expect(r.status).toBe(status);
        expect(r.headers["location"]).toBe("/redirect/to/blah");
      });
    }
  });

  it("should make the location url an absolute url if currently a relative url", async () => {
    await request({}, (r) => {
      expect(r.status).toBe(301);
      expect(r.headers["location"]).toBe("http://example.org/redirect/to/blah");
    });
    await request({ status: 302, location: "/redirect" }, (r) => {
      expect(r.status).toBe(302);
      expect(r.headers["location"]).toBe("http://example.org/redirect");
    });
  });

  it("should use the request path if the relative url is given and doesn't start with a slash", async () => {
    await request({ status: 303, location: "redirect/to/blah" }, (r) => {
      expect(r.status).toBe(303);
      expect(r.headers["location"]).toBe("http://example.org/path/to/redirect/to/blah");
    });
    await request({ status: 303, location: "redirect" }, (r) => {
      expect(r.status).toBe(303);
      expect(r.headers["location"]).toBe("http://example.org/path/to/redirect");
    });
  });

  it("should use a given block to make the url absolute", async () => {
    await request({ block: (_env, _res) => "https://example.org" }, (r) => {
      expect(r.status).toBe(301);
      expect(r.headers["location"]).toBe("https://example.org/redirect/to/blah");
    });
    await request(
      { status: 303, location: "/redirect", block: (_env, _res) => "https://e.org:9999/blah" },
      (r) => {
        expect(r.status).toBe(303);
        expect(r.headers["location"]).toBe("https://e.org:9999/blah/redirect");
      },
    );
  });

  it("should not modify the location url unless the response is a redirect", async () => {
    let status = 200;
    defApp = async (_env) => [status, { "Content-Type": "text/html" }, [""]];
    await request({}, (r) => {
      expect(r.status).toBe(200);
      expect(new Headers().merge(r.headers as never)).not.toInclude("Location");
    });
    status = 404;
    defApp = async (_env) => [status, { "Content-Type": "text/html", Location: "redirect" }, [""]];
    await request({}, (r) => {
      expect(r.status).toBe(404);
      expect(r.headers["location"]).toBe("redirect");
    });
  });

  it("should not modify the location url if it is already an absolute url", async () => {
    await request({ location: "https://example.org/" }, (r) => {
      expect(r.status).toBe(301);
      expect(r.headers["location"]).toBe("https://example.org/");
    });
    await request({ status: 302, location: "https://e.org:9999/redirect" }, (r) => {
      expect(r.status).toBe(302);
      expect(r.headers["location"]).toBe("https://e.org:9999/redirect");
    });
  });
});
