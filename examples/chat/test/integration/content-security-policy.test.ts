import { beforeEach, describe, expect, it } from "vitest";
import { Blob } from "@blazetrails/activestorage";
import { Current } from "@blazetrails/activestorage/app/models/active-storage/current.js";
import { HTML5 } from "@blazetrails/nokogiri";
import { Digest, File, IO, StringIO, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "../../app/controllers/application-controller.ts";
import { useIntegrationTest } from "../test-helper.ts";

const PAGE_PATH = "/";

type AssetConfig = { relativeUrlRoot: string | null; assetHost: unknown };
type Url = (blob: Blob, options?: { disposition: string }) => string;

const config = (): AssetConfig =>
  (ApplicationController as unknown as { config(): AssetConfig }).config();

const application = () =>
  Trails.application as unknown as {
    envConfig(): Record<string, unknown>;
    middleware: { middlewares: { klass: unknown }[] };
  };

/** What DISABLE_CONTENT_SECURITY_POLICY=true leaves at boot: no application policy. */
async function withoutPolicy(block: () => Promise<void>): Promise<void> {
  const envConfig = application().envConfig();
  const previous = envConfig["action_dispatch.content_security_policy"];
  delete envConfig["action_dispatch.content_security_policy"];
  try {
    await block();
  } finally {
    envConfig["action_dispatch.content_security_policy"] = previous;
  }
}

async function withConfig<K extends keyof AssetConfig>(
  key: K,
  value: AssetConfig[K],
  block: () => Promise<void>,
): Promise<void> {
  const previous = config()[key];
  config()[key] = value;
  try {
    await block();
  } finally {
    config()[key] = previous;
  }
}

describe("ContentSecurityPolicyTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  async function getPage(): Promise<void> {
    await t().get(PAGE_PATH);
    while (t().response.isRedirect) await t().followRedirectBang();
    t().assertResponse(":success");
  }

  const policy = (): string => t().response.headers.get("Content-Security-Policy") as string;
  const scriptSrc = (): string[] => /script-src ([^;]+)/.exec(policy())![1].split(" ");
  const page = () => HTML5.parse(String(t().response.body));
  const urls = (): string[] => [
    ...[...page().css("link[rel=modulepreload]")].map((link) => link.get("href")!),
    ...[...page().css("script[src]")].map((script) => script.get("src")!),
  ];
  const absolute = (url: string): string => new URL(url, t().request.baseUrl).href;

  /**
   * CSP source matching on a first request: 'self' and a bare origin match any path, a path ending
   * in / matches as a prefix, any other path exactly. A source without a scheme takes the page's.
   */
  function isAllowedByPath(sources: string[], href: string): boolean {
    const url = new URL(href);
    return sources.some((source) => {
      if (source.startsWith("'") && source !== "'self'") return false;
      const { origin, path } =
        source === "'self'"
          ? { origin: t().request.baseUrl, path: "" }
          : /^(?<origin>[a-z]+:\/\/[^/]+)(?<path>.*)$/.exec(
              source.includes("://") ? source : `${t().request.scheme}://${source}`,
            )!.groups!;
      return (
        new URL(origin).origin === url.origin &&
        (path === "" ||
          (path.endsWith("/") ? url.pathname.startsWith(path) : url.pathname === path))
      );
    });
  }

  /** Every page script is allowed by a source with a path, never by a bare origin. */
  function assertScriptsAllowedByPath(sources: string[], hrefs: string[], message?: string): void {
    expect(
      sources.filter((source) => /^([a-z]+:\/\/)?[^/']+\/?$/.test(source)),
      message,
    ).toEqual([]);
    for (const href of hrefs)
      expect(isAllowedByPath(sources, href), `${href} ${message}`).toBe(true);
  }

  it("enforcing policy allows exactly the inline scripts the page carries", async () => {
    await getPage();

    expect(policy()).not.toBeNull();
    expect(t().response.headers.get("Content-Security-Policy-Report-Only") ?? null).toBeNull();
    expect(policy()).toMatch("object-src 'none'");
    expect(policy()).toMatch("base-uri 'self'");
    expect(policy()).not.toMatch("unsafe-inline");
    expect(policy()).not.toMatch("nonce-");
    expect(/worker-src ([^;]+)/.exec(policy())![1]).toBe("www.example.com/service-worker.js");

    expect(scriptSrc()).not.toContain("'self'");
    expect(scriptSrc()).toContain("www.example.com/vite-test/");
    const inline = [...page().css("script")].filter(
      (s) => s.get("src") == null && s.get("type") !== "text/template",
    );
    expect(scriptSrc().filter((source) => source.startsWith("'sha256-"))).toEqual(
      inline.map((script) => `'sha256-${Digest.SHA256.base64digest(script.text())}'`),
    );
  });

  it("scripts may load from a configured asset host, however it's written", async () => {
    const hosts: [unknown, RegExp][] = [
      ["https://cdn.example.test", /^https:\/\/cdn\.example\.test$/],
      ["cdn.example.test", /^http:\/\/cdn\.example\.test$/],
      ["//cdn.example.test", /^http:\/\/cdn\.example\.test$/],
      ["https://assets%d.example.test", /^https:\/\/assets[0-3]\.example\.test$/],
      [(_source: string) => "https://one.example.test", /^https:\/\/one\.example\.test$/],
      [
        (_source: string, request: { host: string }) => `https://${request.host}.example.test`,
        /^https:\/\/www\.example\.com\.example\.test$/,
      ],
    ];
    for (const [assetHost, expectedOrigin] of hosts) {
      await withConfig("assetHost", assetHost, async () => {
        await getPage();

        const origins = new Set(urls().map((url) => new URL(absolute(url)).origin));
        origins.delete(t().request.baseUrl);

        expect([...origins], String(assetHost)).not.toEqual([]);
        for (const origin of origins) expect(origin, String(assetHost)).toMatch(expectedOrigin);
        assertScriptsAllowedByPath(scriptSrc(), urls().map(absolute), String(assetHost));
      });
    }
  });

  it("an asset host whose path contains the asset directory is limited to the directory it serves", async () => {
    await withConfig("assetHost", "https://cdn.example.test/vite-test", async () => {
      await getPage();

      expect(scriptSrc()).toContain("https://cdn.example.test/vite-test/vite-test/");
      expect(
        isAllowedByPath(
          scriptSrc(),
          "https://cdn.example.test/vite-test/rails/active_storage/blobs/proxy/x/upload.js",
        ),
      ).toBe(false);
    });
  });

  it("the sign-in page is limited to the asset directory too", async () => {
    t().cookies.delete("session_token");
    await t().get(t().newSessionUrl());
    t().assertResponse(":success");

    expect(scriptSrc()).not.toContain("'self'");
    expect(scriptSrc()).toContain("www.example.com/vite-test/");
  });

  it("scripts are limited to the asset directory under a relative root", async () => {
    await withConfig("relativeUrlRoot", "/chat", async () => {
      await getPage();

      expect(urls()).not.toEqual([]);
      expect(urls().filter((url) => !url.startsWith("/chat/vite-test/"))).toEqual([]);
      expect(scriptSrc()).toContain("www.example.com/chat/vite-test/");
      assertScriptsAllowedByPath(scriptSrc(), urls().map(absolute));
    });
  });

  it("this origin's sources keep a non-default port and take the page's scheme", async () => {
    t().hostBang("www.example.com:8443");
    await getPage();

    expect(scriptSrc()).toContain("www.example.com:8443/vite-test/");
    expect(/worker-src ([^;]+)/.exec(policy())![1]).toBe("www.example.com:8443/service-worker.js");
  });

  it("uploads can't load as scripts", async () => {
    await getPage();

    const blob = await Blob.createAndUploadBang({
      io: new StringIO("alert(1)"),
      filename: "upload.js",
      contentType: "text/javascript",
    });

    const diskUrl = await Current.set(
      { urlOptions: { protocol: "http", host: "www.example.com" } },
      async () => await blob.url(),
    );

    const { trailsBlobUrl, trailsStorageProxyUrl } = t() as unknown as Record<string, Url>;
    for (const url of [
      trailsBlobUrl.call(t(), blob),
      trailsBlobUrl.call(t(), blob, { disposition: "inline" }),
      trailsStorageProxyUrl.call(t(), blob),
      diskUrl,
    ]) {
      expect(isAllowedByPath(scriptSrc(), url), `${url} allowed by ${scriptSrc()}`).toBe(false);
    }
  });

  it("with the policy turned off, pages send none", async () => {
    await withoutPolicy(async () => {
      await getPage();

      expect(t().response.headers.get("Content-Security-Policy") ?? null).toBeNull();
    });
  });

  it("the escape hatch boots without a policy", async () => {
    const output = await IO.popen(
      [
        { DISABLE_CONTENT_SECURITY_POLICY: "true" },
        Trails.root()!.join("bin/trails").toString(),
        "runner",
        "process.stdout.write(String(Trails.application.config.contentSecurityPolicy()))",
      ],
      { err: File.open(File.NULL, "w") },
    );

    expect(new TextDecoder().decode(output.read())).toBe("null");
  });

  it("uploaded files are guarded on their way out", () => {
    expect(application().middleware.middlewares.map((m) => m.klass)).toContain(
      (TopLevel as unknown as { UploadedScriptGuard: unknown }).UploadedScriptGuard,
    );
  });
});
