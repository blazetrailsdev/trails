import { Lint, MockRequest, type RackApp, type RackResponse } from "@blazetrails/rack";
import { beforeEach, describe, expect, it } from "vitest";
import { Access } from "../lib/contrib/access.js";

describe("Rack::Access", () => {
  let app: RackApp;
  let mockAddr1: string;
  let mockAddr2: string;
  let mockAddrLocalhost: string;
  let mockAddrRange: string;

  beforeEach(() => {
    app = async (_env): Promise<RackResponse> => [200, { "content-type": "text/plain" }, ["hello"]];
    mockAddr1 = "111.111.111.111";
    mockAddr2 = "192.168.1.222";
    mockAddrLocalhost = "127.0.0.1";
    mockAddrRange = "192.168.1.0/24";
  });

  function access(app: RackApp, options: Record<string, string[]> = {}): Lint {
    return new Lint(new Access(app, options));
  }

  it("default configuration should deny non-local requests", async () => {
    const req = new MockRequest(access(app));
    const res = await req.get("/", { REMOTE_ADDR: mockAddr1 });

    expect(res.status).toBe(403);
    expect(res.body).toBe("");
  });

  it("default configuration should allow requests from 127.0.0.1", async () => {
    const req = new MockRequest(access(app));
    const res = await req.get("/", { REMOTE_ADDR: mockAddrLocalhost });

    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
  });

  it("should allow remote addresses in allow_ipmasking", async () => {
    const req = new MockRequest(access(app, { "/": [mockAddr1] }));
    const res = await req.get("/", { REMOTE_ADDR: mockAddr1 });

    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
  });

  it("should deny remote addresses not in allow_ipmasks", async () => {
    const req = new MockRequest(access(app, { "/": [mockAddr1] }));
    const res = await req.get("/", { REMOTE_ADDR: mockAddr2 });

    expect(res.status).toBe(403);
    expect(res.body).toBe("");
  });

  it("should allow remote addresses in allow_ipmasks range", async () => {
    const req = new MockRequest(access(app, { "/": [mockAddrRange] }));
    const res = await req.get("/", { REMOTE_ADDR: mockAddr2 });

    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
  });

  it("should deny remote addresses not in allow_ipmasks range", async () => {
    const req = new MockRequest(access(app, { "/": [mockAddrRange] }));
    const res = await req.get("/", { REMOTE_ADDR: mockAddr1 });

    expect(res.status).toBe(403);
    expect(res.body).toBe("");
  });

  it("should allow remote addresses in one of allow_ipmasking", async () => {
    const req = new MockRequest(access(app, { "/": [mockAddrRange, mockAddrLocalhost] }));

    let res = await req.get("/", { REMOTE_ADDR: mockAddr2 });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
  });

  it("should deny remote addresses not in one of allow_ipmasks", async () => {
    const req = new MockRequest(access(app, { "/": [mockAddrRange, mockAddrLocalhost] }));
    const res = await req.get("/", { REMOTE_ADDR: mockAddr1 });

    expect(res.status).toBe(403);
    expect(res.body).toBe("");
  });

  it("handles paths correctly", async () => {
    const req = new MockRequest(
      access(app, {
        "http://foo.org/bar": [mockAddrLocalhost],
        "/foo": [mockAddrLocalhost],
        "/foo/bar": [mockAddrRange, mockAddrLocalhost],
      }),
    );

    let res = await req.get("/", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/qux", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/foo", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/foo", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/foo/", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/foo/", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/foo/bar", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/foo/bar", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
    res = await req.get("/foo/bar", { REMOTE_ADDR: mockAddr2 });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/foo/bar/", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/foo/bar/", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/foo///bar//quux", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/foo///bar//quux", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/foo/quux", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/foo/quux", { REMOTE_ADDR: mockAddrLocalhost });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");

    res = await req.get("/bar", { REMOTE_ADDR: mockAddr1 });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
    res = await req.get("/bar", { REMOTE_ADDR: mockAddr1, HTTP_HOST: "foo.org" });
    expect(res.status).toBe(403);
    expect(res.body).toBe("");
    res = await req.get("/bar", { REMOTE_ADDR: mockAddrLocalhost, HTTP_HOST: "foo.org" });
    expect(res.status).toBe(200);
    expect(res.body).toBe("hello");
  });
});
