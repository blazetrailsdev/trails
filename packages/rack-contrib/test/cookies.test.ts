/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors the `if Rack.release < "3"` arms of the spec */
import { Lint, MockRequest, release, type RackApp } from "@blazetrails/rack";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import { Cookies, type CookieJar } from "../lib/contrib/cookies.js";

describe("Rack::Cookies", () => {
  function cookies(app: RackApp): Lint {
    return new Lint(new Cookies(app));
  }

  it("should be able to read received cookies", async () => {
    const app = cookies(async (env) => {
      const cookies = env["rack.cookies"] as CookieJar;
      const [foo, quux] = [cookies.get("foo"), cookies.get("quux")];
      return [200, { "Content-Type": "text/plain" }, [`foo: ${foo}, quux: ${quux}`]];
    });

    const response = await new MockRequest(app).get("/", { HTTP_COOKIE: "foo=bar;quux=h&m" });
    expect(response.body).toBe("foo: bar, quux: h&m");
  });

  it("should be able to set new cookies", async () => {
    const app = cookies(async (env) => {
      const cookies = env["rack.cookies"] as CookieJar;
      cookies.set("foo", "bar");
      cookies.set("quux", "h&m");
      return [200, { "Content-Type": "text/plain" }, []];
    });

    const response = await new MockRequest(app).get("/");
    if (release() < "3") {
      expect((response.headers["set-cookie"] as string).split("\n").sort()).toEqual([
        "foo=bar; path=/",
        "quux=h%26m; path=/",
      ]);
    } else {
      expect((response.headers["set-cookie"] as unknown as string[]).sort()).toEqual([
        "foo=bar; path=/",
        "quux=h%26m; path=/",
      ]);
    }
  });

  it("should be able to set cookie with options", async () => {
    const app = cookies(async (env) => {
      const cookies = env["rack.cookies"] as CookieJar;
      cookies.set("foo", { value: "bar", path: "/login", secure: true });
      return [200, { "Content-Type": "text/plain" }, []];
    });

    const response = await new MockRequest(app).get("/");
    expect(response.headers["set-cookie"]).toBe("foo=bar; path=/login; secure");
  });

  it("should be able to delete received cookies", async () => {
    const app = cookies(async (env) => {
      const cookies = env["rack.cookies"] as CookieJar;
      hashDelete(cookies, "foo");
      const [foo, quux] = [cookies.get("foo"), cookies.get("quux")];
      return [200, { "Content-Type": "text/plain" }, [`foo: ${foo ?? ""}, quux: ${quux}`]];
    });

    const response = await new MockRequest(app).get("/", { HTTP_COOKIE: "foo=bar;quux=h&m" });
    expect(response.body).toBe("foo: , quux: h&m");
    expect(response.headers["set-cookie"]).toMatch(/foo=(;|$)/m);
  });
});
