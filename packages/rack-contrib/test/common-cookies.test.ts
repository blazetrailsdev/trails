import {
  Builder,
  Lint,
  LintError,
  MockRequest,
  release,
  type MockResponse,
  type RackHeaders,
} from "@blazetrails/rack";
import { beforeEach, describe, expect, it } from "vitest";
import { CommonCookies } from "../lib/contrib/common-cookies.js";

describe("Rack::CommonCookies", () => {
  let app: Lint;

  beforeEach(() => {
    app = new Lint(
      new Builder(null, {}, (b) => {
        b.use(CommonCookies);
        b.run(async (env) => [200, { "Set-Cookie": env["HTTP_COOKIE"] } as RackHeaders, []]);
      }),
    );
  });

  function request(): MockRequest {
    return new MockRequest(app);
  }

  async function makeRequest(domain: string, cookies = "key=value"): Promise<MockResponse> {
    return request().get("/", { HTTP_COOKIE: cookies, HTTP_HOST: domain });
  }

  it("should use .domain.com for cookies from domain.com", async () => {
    const response = await makeRequest("domain.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com");
  });

  it("should use .domain.com for cookies from www.domain.com", async () => {
    const response = await makeRequest("www.domain.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com");
  });

  it("should use .domain.com for cookies from subdomain.domain.com", async () => {
    const response = await makeRequest("subdomain.domain.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com");
  });

  it("should use .domain.com for cookies from 0.subdomain1.subdomain2.domain.com", async () => {
    const response = await makeRequest("0.subdomain1.subdomain2.domain.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com");
  });

  it("should use .domain.local for cookies from domain.local", async () => {
    const response = await makeRequest("0.subdomain1.subdomain2.domain.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com");
  });

  it("should use .domain.local for cookies from subdomain.domain.local", async () => {
    const response = await makeRequest("subdomain.domain.local");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.local");
  });

  it("should use .domain.com.ua for cookies from domain.com.ua", async () => {
    const response = await makeRequest("domain.com.ua");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com.ua");
  });

  it("should use .domain.com.ua for cookies from subdomain.domain.com.ua", async () => {
    const response = await makeRequest("subdomain.domain.com.ua");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com.ua");
  });

  it("should use .domain.co.uk for cookies from domain.co.uk", async () => {
    const response = await makeRequest("domain.co.uk");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.co.uk");
  });

  it("should use .domain.co.uk for cookies from subdomain.domain.co.uk", async () => {
    const response = await makeRequest("subdomain.domain.co.uk");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.co.uk");
  });

  it("should use .domain.eu.com for cookies from domain.eu.com", async () => {
    const response = await makeRequest("domain.eu.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.eu.com");
  });

  it("should use .domain.eu.com for cookies from subdomain.domain.eu.com", async () => {
    const response = await makeRequest("subdomain.domain.eu.com");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.eu.com");
  });

  it.runIf(release() < "3")("should work with multiple cookies", async () => {
    const response = await makeRequest("sub.domain.bz", "key=value\nkey1=value2");
    expect(response.headers["set-cookie"]).toBe(
      "key=value; domain=.domain.bz\nkey1=value2; domain=.domain.bz",
    );
  });

  it.runIf(release() > "3")("should not work with multiple cookies", async () => {
    const error = makeRequest("sub.domain.bz", "key=value\nkey1=value2");
    await expect(error).rejects.toThrow(LintError);
    await expect(error).rejects.toMatchObject({
      message: expect.stringMatching(/invalid header value/),
    });
  });

  it("should work with cookies which have explicit domain", async () => {
    const response = await makeRequest("sub.domain.bz", "key=value; domain=domain.bz");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.bz");
  });

  it("should not touch cookies if domain is localhost", async () => {
    const response = await makeRequest("localhost");
    expect(response.headers["set-cookie"]).toBe("key=value");
  });

  it("should not touch cookies if domain is ip address", async () => {
    const response = await makeRequest("127.0.0.1");
    expect(response.headers["set-cookie"]).toBe("key=value");
  });

  it("should use .domain.com for cookies from subdomain.domain.com:3000", async () => {
    const response = await makeRequest("subdomain.domain.com:3000");
    expect(response.headers["set-cookie"]).toBe("key=value; domain=.domain.com");
  });
});
