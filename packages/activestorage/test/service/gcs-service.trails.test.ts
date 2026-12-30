import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { OpenSSL } from "@blazetrails/ruby-compat";
import { Gaxios, type GaxiosOptions } from "@google-cloud/storage";
import { Service } from "../../lib/service.js";
import "../../lib/service/configurator.js";
import { MetadataServerError, MetadataServerNotFoundError } from "../../lib/service/gcs-service.js";
import { FileNotFoundError, IntegrityError } from "../../lib/errors.js";
import { gcsConfiguration } from "../support/service-configurations.js";

type Transporter = { defaults: { fetchImplementation?: typeof fetch } };
type Iam = {
  issuer(): Promise<string>;
  iamClient(): Promise<{ authorization: unknown; client: Transporter }>;
};

function iamService(gcs: Record<string, unknown> = {}): Service & Iam {
  return Service.configure("gcs", {
    gcs: { ...gcsConfiguration("bucket"), iam: true, ...gcs },
  }) as unknown as Service & Iam;
}

function stubMetadataServer(email: string | null, { flavor = "Google" } = {}) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    if (url.endsWith("/computeMetadata/v1/"))
      return new Response("", { headers: { "Metadata-Flavor": flavor } });
    return email == null ? new Response("", { status: 404 }) : new Response(email);
  });
  return calls;
}

async function stubSignBlob(service: Iam, response: Response) {
  const request = vi.fn(async (_url: string, _init?: RequestInit) => response);
  (await service.iamClient()).client.defaults.fetchImplementation = (input, init) =>
    request(String(input), init);
  return request;
}

function signDirectUpload(service: Service) {
  return service.urlForDirectUpload("key", {
    expiresIn: minutes(5),
    contentType: "text/plain",
    contentLength: 9,
    checksum: OpenSSL.Digest.MD5.base64digest("Some text"),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GCSService IAM signing", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_APPLICATION_CREDENTIALS", "/nonexistent/application_default.json");
  });

  it("issuer prefers gsaEmail over the metadata server", async () => {
    const calls = stubMetadataServer("metadata@project.iam.gserviceaccount.com");
    const service = iamService({ gsaEmail: "gsa@project.iam.gserviceaccount.com" });

    expect(await service.issuer()).toBe("gsa@project.iam.gserviceaccount.com");
    expect(calls).toEqual([]);
  });

  it("issuer falls back to the metadata server email, and memoizes", async () => {
    const calls = stubMetadataServer("metadata@project.iam.gserviceaccount.com");
    const service = iamService();

    expect(await service.issuer()).toBe("metadata@project.iam.gserviceaccount.com");
    expect(await service.issuer()).toBe("metadata@project.iam.gserviceaccount.com");
    expect(calls).toHaveLength(2);
  });

  it("raises MetadataServerNotFoundError without a metadata server", async () => {
    stubMetadataServer("unused", { flavor: "" });
    await expect(iamService().issuer()).rejects.toBeInstanceOf(MetadataServerNotFoundError);
  });

  it("raises MetadataServerNotFoundError when the metadata server is unreachable", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await expect(iamService().issuer()).rejects.toBeInstanceOf(MetadataServerNotFoundError);
  });

  it("raises MetadataServerError when the metadata server has no email", async () => {
    stubMetadataServer(null);
    await expect(iamService().issuer()).rejects.toBeInstanceOf(MetadataServerError);
  });

  it("signs a direct upload URL through IAM signBlob for the issuer", async () => {
    const service = iamService({ gsaEmail: "gsa@project.iam.gserviceaccount.com" });
    (await service.iamClient()).authorization = {};
    const request = await stubSignBlob(service, Response.json({ signedBlob: "c2lnbmVk" }));

    const url = await signDirectUpload(service);

    expect(request).toHaveBeenCalledWith(
      "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/gsa@project.iam.gserviceaccount.com:signBlob",
      expect.objectContaining({ method: "POST" }),
    );
    const query = new URL(url).searchParams;
    expect(query.get("GoogleAccessId")).toBe("gsa@project.iam.gserviceaccount.com");
    expect(query.get("Signature")).toBe("c2lnbmVk");
  });

  it("sends a String authorization as a Bearer token", async () => {
    const service = iamService({ gsaEmail: "gsa@project.iam.gserviceaccount.com" });
    (await service.iamClient()).authorization = "token";
    const request = await stubSignBlob(service, Response.json({ signedBlob: "c2lnbmVk" }));

    await signDirectUpload(service);

    const headers = new Headers(request.mock.calls[0][1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer token");
  });

  it("raises when signBlob answers an error status", async () => {
    const service = iamService({ gsaEmail: "gsa@project.iam.gserviceaccount.com" });
    (await service.iamClient()).authorization = {};
    await stubSignBlob(service, new Response("denied", { status: 403 }));

    await expect(signDirectUpload(service)).rejects.toThrow();
  });

  it("leaves authorization nil when application default credentials cannot load", async () => {
    const service = iamService({ gsaEmail: "gsa@project.iam.gserviceaccount.com" });

    expect((await service.iamClient()).authorization).toBeNull();
  });
});

describe("GCSService error mapping", () => {
  function gcsService(status: number): Service {
    const service = Service.configure("gcs", { gcs: gcsConfiguration("bucket") });
    const transport = (
      service as unknown as { client(): { storageTransport: { authClient: object } } }
    ).client().storageTransport;
    const gaxios = new Gaxios();
    transport.authClient = {
      getProjectId: async () => "trails",
      request: (opts: GaxiosOptions) =>
        gaxios.request({
          ...opts,
          retry: false,
          fetchImplementation: async () =>
            Response.json({ error: { code: status, message: "stubbed" } }, { status }),
        }),
    };
    return service;
  }

  it("raises IntegrityError when the upload answers 400", async () => {
    await expect(
      gcsService(400).upload(
        "key",
        { read: () => "Some text" },
        {
          checksum: OpenSSL.Digest.MD5.base64digest("Some text"),
        },
      ),
    ).rejects.toBeInstanceOf(IntegrityError);
  });

  it("raises FileNotFoundError when the download answers 404", async () => {
    await expect(gcsService(404).download("key")).rejects.toBeInstanceOf(FileNotFoundError);
  });
});
