import { createServer, type Server, type Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParameterMissing } from "@blazetrails/actionpack";
import { seconds, type Duration } from "@blazetrails/activesupport";
import { Resolv } from "@blazetrails/ruby-compat";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import {
  allowNetConnect,
  stubDnsResolution,
  stubRequest,
  useIntegrationTest,
} from "../test-helper.ts";
import { UnfurlLinksController } from "../../app/controllers/unfurl-links-controller.ts";
import { Fetch } from "../../app/models/opengraph/fetch.ts";
import { PrivateNetworkGuard } from "../../lib/restricted-http/private-network-guard.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function stubConst<T>(
  klass: object,
  name: string,
  value: unknown,
  block: () => Promise<T>,
): Promise<T> {
  const original = Object.getOwnPropertyDescriptor(klass, name)!;
  Object.defineProperty(klass, name, { ...original, value });
  try {
    return await block();
  } finally {
    Object.defineProperty(klass, name, original);
  }
}

describe("UnfurlLinksControllerTest", () => {
  const t = useIntegrationTest();
  const json = () => JSON.parse(t().response.body) as Record<string, unknown>;

  beforeEach(async () => {
    await t().signIn("david");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const stubSuccessfulRequest = ({
    url = "https://www.example.com/",
    title = "Hey!",
    description = "desc..",
  }: { url?: string; title?: string; description?: string } = {}) => {
    stubRequest("get", url, {
      status: 200,
      body: `<html><head><meta property="og:url" content="https://example.com"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="https://example.com/image.png"></head></html>`,
      headers: { "content-type": "text/html" },
    });

    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  };

  const withLocalHost = async (
    respond: (client: Socket) => unknown,
    block: (url: string, connections: Socket[]) => Promise<void>,
  ) => {
    const connections: Socket[] = [];
    const server: Server = createServer((client) => {
      connections.push(client);
      client.on("error", () => {});
      client.once("data", () => {
        void Promise.resolve(respond(client)).catch(() => {});
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      vi.spyOn(PrivateNetworkGuard, "resolve").mockResolvedValue("127.0.0.1");
      allowNetConnect("www.example.com");
      const port = (server.address() as { port: number }).port;
      await block(`http://www.example.com:${port}/`, connections);
    } finally {
      for (const c of connections) c.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  };

  const assertUnfurlsNothingWithin = async (limit: Duration, block: () => Promise<unknown>) => {
    const started = performance.now();
    await block();
    t().assertResponse(":no_content");
    expect((performance.now() - started) / 1000).toBeLessThan(limit.inSeconds());
  };

  it("create", async () => {
    stubSuccessfulRequest();

    await t().post(t().unfurlLinkUrl(), { params: { url: "https://www.example.com" } });
    t().assertResponse(":success");

    const jsonResponse = json();
    expect(jsonResponse["title"]).toEqual("Hey!");
    expect(jsonResponse["url"]).toEqual("https://example.com");
    expect(jsonResponse["image"]).toEqual("https://example.com/image.png");
    expect(jsonResponse["description"]).toEqual("desc..");
  });

  it("create strips markup from the title and description", async () => {
    const entityEncodedImageTag =
      "&#x3c;&#x69;&#x6d;&#x67;&#x20;&#x73;&#x72;&#x63;&#x3d;&#x61;&#x20;&#x6f;&#x6e;&#x65;&#x72;&#x72;&#x6f;&#x72;&#x3d;&#x70;&#x72;&#x6f;&#x6d;&#x70;&#x74;&#x28;&#x31;&#x29;&#x3e;";
    stubSuccessfulRequest({
      title: `${entityEncodedImageTag}Hey!`,
      description: `${entityEncodedImageTag}desc..`,
    });

    await t().post(t().unfurlLinkUrl(), { params: { url: "https://www.example.com" } });
    t().assertResponse(":success");

    const jsonResponse = json();
    expect(jsonResponse["title"]).toEqual("Hey!");
    expect(jsonResponse["description"]).toEqual("desc..");
  });

  it("create with missing opengraph meta tags", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "<html><head></head></html>",
      headers: {},
    });

    await t().post(t().unfurlLinkUrl(), { params: { url: "https://www.example.com" } });
    t().assertResponse(":no_content");
  });

  it("create returns no content when the title and description are only a markup tag", async () => {
    const imageTag = "<img src='x' onerror='alert(document.domain)'/>";
    const body =
      "<html><head>" +
      '<meta property="og:url" content="https://example.com">' +
      `<meta property="og:title" content="${imageTag}">` +
      `<meta property="og:description" content="${imageTag}">` +
      '<meta property="og:image" content="https://example.com/image.png">' +
      "</head></html>";
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    await t().post(t().unfurlLinkUrl(), { params: { url: "https://www.example.com" } });
    t().assertResponse(":no_content");
  });

  it("create with a missing URL", async () => {
    await expect(async () => {
      await t().post(t().unfurlLinkUrl(), { params: { url: "" } });
      t().assertResponse(":bad_request");
    }).rejects.toThrow(ParameterMissing);
  });

  it("create for twitter.com", async () => {
    stubSuccessfulRequest({ url: "https://fxtwitter.com/dhh/status/834146806594433025" });

    await t().post(t().unfurlLinkUrl(), {
      params: { url: "https://twitter.com/dhh/status/834146806594433025" },
    });
    t().assertResponse(":success");
    expect(json()["title"]).toEqual("Hey!");
  });

  it("create for x.com", async () => {
    stubSuccessfulRequest({ url: "https://fxtwitter.com/dhh/status/834146806594433025" });

    await t().post(t().unfurlLinkUrl(), {
      params: { url: "https://x.com/dhh/status/834146806594433025" },
    });
    t().assertResponse(":success");
    expect(json()["title"]).toEqual("Hey!");
  });

  it("create gives up on a host that accepts the connection and never answers", async () => {
    await withLocalHost(
      () => {},
      async (url, connections) => {
        await stubConst(Fetch, "TIMEOUT", seconds(0.2), async () => {
          await assertUnfurlsNothingWithin(seconds(1), () =>
            t().post(t().unfurlLinkUrl(), { params: { url } }),
          );
        });
        expect(connections.length, "the GET is not retried").toEqual(1);
      },
    );
  });

  it("create gives up on headers that trickle in past the deadline", async () => {
    const trickleHeaders = async (client: Socket) => {
      client.write("HTTP/1.1 200 OK\r\nX-Padding: ");
      for (let i = 0; i < 100; i++) {
        client.write("x");
        await sleep(50);
      }
      client.write("\r\nContent-Type: text/html\r\nContent-Length: 2\r\n\r\nok");
    };

    await withLocalHost(trickleHeaders, async (url) => {
      await stubConst(UnfurlLinksController, "DEADLINE", seconds(0.5), async () => {
        await assertUnfurlsNothingWithin(seconds(1.5), () =>
          t().post(t().unfurlLinkUrl(), { params: { url } }),
        );
      });
    });
  });

  it("create gives up on a body that trickles in past the deadline", async () => {
    const trickleBody = async (client: Socket) => {
      client.write("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 100\r\n\r\n");
      for (let i = 0; i < 100; i++) {
        client.write("x");
        await sleep(50);
      }
    };

    await withLocalHost(trickleBody, async (url) => {
      await stubConst(UnfurlLinksController, "DEADLINE", seconds(0.5), async () => {
        await assertUnfurlsNothingWithin(seconds(1.5), () =>
          t().post(t().unfurlLinkUrl(), { params: { url } }),
        );
      });
    });
  });

  it("create gives up on redirects that keep coming past the deadline", async () => {
    stubDnsResolution("1.2.3.4");
    stubRequest("get", "https://www.example.com/", {
      status: 302,
      headers: { location: "https://www.example.com/" },
    });
    const stubbed = HTTP.prototype.request as unknown as (...a: unknown[]) => Promise<unknown>;
    vi.spyOn(HTTP.prototype, "request").mockImplementation(async function (
      this: unknown,
      ...args: unknown[]
    ) {
      await sleep(200);
      return await stubbed.apply(this, args);
    } as never);

    await stubConst(UnfurlLinksController, "DEADLINE", seconds(0.5), async () => {
      await assertUnfurlsNothingWithin(seconds(1), () =>
        t().post(t().unfurlLinkUrl(), { params: { url: "https://www.example.com" } }),
      );
    });
  });

  it("create gives up on a host name that takes too long to look up", async () => {
    vi.spyOn(Resolv, "getaddresses").mockImplementation(async () => {
      await sleep(2000);
      return ["1.2.3.4"];
    });
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "<html></html>",
      headers: { "content-type": "text/html" },
    });

    await stubConst(UnfurlLinksController, "DEADLINE", seconds(0.5), async () => {
      await assertUnfurlsNothingWithin(seconds(1), () =>
        t().post(t().unfurlLinkUrl(), { params: { url: "https://www.example.com" } }),
      );
    });
  });
});
