import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import { Resolv, TCPSocket } from "@blazetrails/ruby-compat";
import { URI } from "@blazetrails/ruby-compat/uri";
import { allowNetConnect, stubRequest, useTestCase } from "../../test-helper.ts";
import { Fetch } from "../../../app/models/opengraph/fetch.ts";
import { Violation } from "../../../lib/restricted-http/private-network-guard.ts";

type URL = Parameters<Fetch["fetchDocument"]>[0];

class Thrown extends Error {}

function stubGetaddresses(host: string, ...answers: string[][]) {
  let call = 0;
  return vi.spyOn(Resolv, "getaddresses").mockImplementation(async (name: string) => {
    if (name !== host) throw new Error(`unexpected Resolv.getaddresses(${name})`);
    return answers[Math.min(call++, answers.length - 1)];
  });
}

function interruptConnections(
  tag: string,
  accept: (host: string, port: number | bigint | string) => boolean,
) {
  return vi
    .spyOn(TCPSocket, "open")
    .mockImplementation(async (host: string, port: number | bigint | string) => {
      if (accept(host, port)) throw new Thrown(tag);
      throw new Error(`unexpected TCPSocket.open(${host}, ${port})`);
    });
}

const largeBodyContent = () => "x".repeat(Fetch.MAX_BODY_SIZE + 1);

describe("Opengraph::FetchTest", () => {
  useTestCase();
  let fetch: Fetch;
  let url: URL;

  beforeEach(() => {
    fetch = new Fetch();
    url = URI.parse("https://www.example.com") as URL;
  });
  afterEach(() => vi.restoreAllMocks());

  it("#fetch_document fetches valid HTML", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "<body>ok<body>",
      headers: { "content-type": "text/html" },
    });

    expect(await fetch.fetchDocument(url)).toBe("<body>ok<body>");
  });

  it("#fetch_document discards other content types", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "I'm not HTML!",
      headers: { "content-type": "text/plain" },
    });

    expect(await fetch.fetchDocument(url)).toBeNull();
  });

  it("#fetch_document follows redirects", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 302,
      headers: { location: "https://www.other.com/" },
    });
    stubRequest("get", "https://www.other.com/", {
      status: 200,
      body: "<body>ok<body>",
      headers: { "content-type": "text/html" },
    });

    expect(await fetch.fetchDocument(url)).toBe("<body>ok<body>");
  });

  it("#fetch_document does not follow redirects to private networks", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 302,
      headers: { location: "https://www.other.com/" },
    });
    stubRequest("get", "https://www.other.com/", {
      status: 200,
      body: "<body>ok<body>",
      headers: { "content-type": "text/html" },
    });
    stubGetaddresses("www.other.com", ["127.0.0.1"]);

    await expect(fetch.fetchDocument(url, { ip: "1.2.3.4" })).rejects.toThrow(Violation);
  });

  it("#fetch_document resolves hostnames once to avoid DNS rebinding", async () => {
    stubGetaddresses(url.host!, ["1.2.3.4"], ["127.0.0.1"]);
    const open = interruptConnections(
      "dns_not_rebound",
      (host, port) => host === "1.2.3.4" && port === 443,
    );

    await expect(fetch.fetchDocument(url)).rejects.toThrow("dns_not_rebound");
    expect(open.mock.calls.some(([host]) => host === url.host)).toBe(false);
  });

  it("#fetch_document resolves redirect location hostnames once to avoid DNS rebinding", async () => {
    stubRequest("get", "https://www.other.com/", {
      status: 302,
      headers: { location: url.toString() },
    });

    allowNetConnect(url.host!);
    stubGetaddresses(url.host!, ["1.2.3.4"], ["127.0.0.1"]);
    const open = interruptConnections(
      "dns_not_rebound",
      (host, port) => host === "1.2.3.4" && port === 443,
    );

    await expect(
      fetch.fetchDocument(URI.parse("https://www.other.com/") as URL, { ip: "1.2.3.4" }),
    ).rejects.toThrow("dns_not_rebound");
    expect(open.mock.calls.some(([host]) => host === url.host)).toBe(false);
  });

  it("#fetch_document connects to the resolved IP even when a proxy is configured", async () => {
    const localUrl = URI.parse("http://www.example.com/") as URL;
    const saved = Object.fromEntries(
      ["http_proxy", "HTTP_PROXY", "no_proxy", "NO_PROXY"].map((k) => [k, process.env[k]]),
    );
    try {
      for (const k of ["no_proxy", "NO_PROXY"]) delete process.env[k];
      for (const k of ["http_proxy", "HTTP_PROXY"]) process.env[k] = "http://proxy.internal:3128";

      const open = interruptConnections(
        "not_proxied",
        (host, port) => host === "1.2.3.4" && port === 80,
      );

      await expect(fetch.fetchDocument(localUrl, { ip: "1.2.3.4" })).rejects.toThrow("not_proxied");
      expect(open.mock.calls.some(([host]) => host === "proxy.internal")).toBe(false);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("#fetch_document is empty following redirects that never finish", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 302,
      headers: { location: "https://www.example.com/" },
    });

    await expect(fetch.fetchDocument(url)).rejects.toThrow(Fetch.TooManyRedirectsError);
  });

  it("#fetch_document ignores large responses", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "too large",
      headers: { "content-length": String(Numeric.gigabytes(1)), "content-type": "text/html" },
    });

    expect(await fetch.fetchDocument(url)).toBeNull();
  });

  it("#fetch_document ignores large responses that were missing their content length", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: largeBodyContent(),
      headers: { "content-type": "text/html" },
    });

    expect(await fetch.fetchDocument(url)).toBeNull();
  });

  it("#fetch_document ignores large responses that were lying about their content length", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: largeBodyContent(),
      headers: { "content-length": String(Numeric.megabytes(1)), "content-type": "text/html" },
    });

    expect(await fetch.fetchDocument(url)).toBeNull();
  });

  it("fetch content type", async () => {
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const imageUrl = URI.parse("https://example.com/image.png") as URL;
    expect(await fetch.fetchContentType(imageUrl)).toBe("image/png");
  });
});
