import { hashAref } from "@blazetrails/ruby-compat/hash";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { currentTimeInstant, Duration, TopLevel } from "@blazetrails/activesupport";
import { stub } from "@blazetrails/activesupport/testing/method-call-assertions";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import { ActionController } from "@blazetrails/actionpack";
import { ControllerTestRequest, IntegrationTest } from "@blazetrails/actionpack/testing";
import { SecureRandom, StandardError } from "@blazetrails/ruby-compat";
import "../../support/database/setup.js";
import type { app } from "../../support/database/setup.js";
import { KeyGenerator } from "@blazetrails/activesupport/key-generator";
import { RotationConfiguration } from "@blazetrails/activesupport/messages/rotation-configuration";
import { ActionDispatch } from "@blazetrails/actionpack";
import { Utils as RackUtils } from "@blazetrails/rack";
import { ActiveStorage } from "../../../lib/active-storage.js";
import { FileNotFoundError } from "../../../lib/errors.js";
import { createBlob, createFileBlob } from "../../support/test-helper.js";
import { ProxyController } from "../../../lib/app/controllers/active-storage/blobs/proxy-controller.js";

type Url = (...args: unknown[]) => string;
type Session = IntegrationTest & {
  integrationSession: { trailsServiceBlobProxyUrl: Url; trailsStorageProxyUrl: Url };
};

function integrationTest(name: string): Session {
  const t = new IntegrationTest(name) as Session;
  return t;
}

async function withEnvConfig(overrides: Record<string, unknown>, block: () => Promise<void>) {
  const envConfig = (TopLevel.Trails!.application! as unknown as typeof app).envConfig();
  const original = Object.fromEntries(
    Object.keys(overrides)
      .filter((key) => Object.hasOwn(envConfig, key))
      .map((key) => [key, envConfig[key]]),
  );
  Object.assign(envConfig, overrides);
  try {
    await block();
  } finally {
    for (const key of Object.keys(overrides)) delete envConfig[key];
    Object.assign(envConfig, original);
  }
}

async function withStreamingChunkMaxSize(size: number, block: () => Promise<void>) {
  const oldSize = ActiveStorage.streamingChunkMaxSize;
  ActiveStorage.streamingChunkMaxSize = size;
  try {
    await block();
  } finally {
    ActiveStorage.streamingChunkMaxSize = oldSize;
  }
}

describe("ActiveStorage::Blobs::ProxyControllerTest", () => {
  let t: Session;

  async function assertCommittedDownloadFailurePreservesResponse(
    errorClass: new (message: string) => Error,
    { protocol }: { protocol: string },
  ) {
    const blob = await createFileBlob({ filename: "racecar.jpg" });
    const mockDownload = async (_key: unknown, block: (chunk: string) => unknown) => {
      await block("first chunk");
      throw new errorClass("Something is not cool!");
    };

    const liveBuffers: { isClosed: boolean }[] = [];
    const buildBuffer = ActionController.LiveResponse.prototype.buildBuffer;
    const mockBuildBuffer = async function (this: unknown, ...args: unknown[]) {
      const buffer = await buildBuffer.apply(this, args as Parameters<typeof buildBuffer>);
      liveBuffers.push(buffer);
      return buffer;
    };
    await stub(
      ActionController.LiveResponse.prototype,
      "buildBuffer",
      mockBuildBuffer,
      [],
      async () => {
        await stub(blob.service, "download", mockDownload, [], async () => {
          await t.get(t.integrationSession.trailsStorageProxyUrl(blob), {
            env: { SERVER_PROTOCOL: protocol },
          });
        });
      },
    );

    t.assertResponse(":ok");
    expect(t.response.headers.get("Cache-Control")).toBe("max-age=3155695200, public, immutable");
    expect(t.response.body).toBe("first chunk");
    expect(liveBuffers.every((buffer) => buffer.isClosed)).toBe(true);
    expect(liveBuffers.length).toBe(protocol === "HTTP/1.1" ? 1 : 0);
  }

  beforeEach(({ task }) => {
    ActiveStorage.verifier = new MessageVerifier("Testing");
    t = integrationTest(task.name);
  });

  afterEach(() => {
    travelBack();
  });

  it("invalid signed ID", async () => {
    await t.get(t.integrationSession.trailsServiceBlobProxyUrl("invalid", "racecar.jpg"));
    t.assertResponse(":not_found");
  });

  it("HTTP caching", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(await createFileBlob({ filename: "racecar.jpg" })),
    );
    t.assertResponse(":success");
    expect(t.response.headers.get("Cache-Control")).toBe("max-age=3155695200, public, immutable");
  });

  it("invalidates cache and returns a 404 if the file is not found on download", async () => {
    const blob = await createFileBlob({ filename: "racecar.jpg" });
    const mockDownload = () => {
      throw new FileNotFoundError("File still uploading!");
    };
    await stub(blob.service, "download", mockDownload, [], async () => {
      await t.get(t.integrationSession.trailsStorageProxyUrl(blob));
    });
    t.assertResponse(":not_found");
    expect(t.response.headers.get("Cache-Control")).toBe("no-cache");
  });

  it("invalidates cache and returns a 500 if an error is raised on download", async () => {
    const blob = await createFileBlob({ filename: "racecar.jpg" });
    const mockDownload = () => {
      throw new StandardError("Something is not cool!");
    };
    await stub(blob.service, "download", mockDownload, [], async () => {
      await t.get(t.integrationSession.trailsStorageProxyUrl(blob));
    });
    t.assertResponse(":internal_server_error");
    expect(t.response.headers.get("Cache-Control")).toBe("no-cache");
  });

  it("preserves a committed HTTP/1.0 response when the file disappears during download", async () => {
    await assertCommittedDownloadFailurePreservesResponse(FileNotFoundError, {
      protocol: "HTTP/1.0",
    });
  });

  it("preserves a committed HTTP/1.1 response when the file disappears during download", async () => {
    await assertCommittedDownloadFailurePreservesResponse(FileNotFoundError, {
      protocol: "HTTP/1.1",
    });
  });

  it("preserves a committed HTTP/1.0 response when storage raises during download", async () => {
    await assertCommittedDownloadFailurePreservesResponse(StandardError, { protocol: "HTTP/1.0" });
  });

  it("preserves a committed HTTP/1.1 response when storage raises during download", async () => {
    await assertCommittedDownloadFailurePreservesResponse(StandardError, { protocol: "HTTP/1.1" });
  });

  it("forcing Content-Type to binary", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(await createBlob({ contentType: "text/html" })),
    );
    expect(t.response.headers.get("Content-Type")).toBe("application/octet-stream");
  });

  it("forcing Content-Disposition to attachment based on type", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(
        await createBlob({ contentType: "application/zip" }),
      ),
    );
    expect(t.response.headers.get("Content-Disposition")).toMatch(/^attachment; /);
  });

  it("caller can change disposition to attachment", async () => {
    const url = t.integrationSession.trailsStorageProxyUrl(
      await createBlob({ contentType: "image/jpeg" }),
      { disposition: "attachment" },
    );
    await t.get(url);
    expect(t.response.headers.get("Content-Disposition")).toMatch(/^attachment; /);
  });

  it("signed ID within expiration duration", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(
        await createFileBlob({ filename: "racecar.jpg" }),
        {
          expiresIn: Duration.minutes(1),
        },
      ),
    );
    t.assertResponse(":success");
  });

  it("Expired signed ID within expiration duration", async () => {
    const url = t.integrationSession.trailsStorageProxyUrl(
      await createFileBlob({ filename: "racecar.jpg" }),
      { expiresIn: Duration.minutes(1) },
    );
    travel(Duration.minutes(2));
    await t.get(url);
    t.assertResponse(":not_found");
  });

  it("signed ID within expiration time", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(
        await createFileBlob({ filename: "racecar.jpg" }),
        {
          expiresAt: currentTimeInstant().add({ minutes: 1 }),
        },
      ),
    );
    t.assertResponse(":success");
  });

  it("Expired signed ID within expiration time", async () => {
    const url = t.integrationSession.trailsStorageProxyUrl(
      await createFileBlob({ filename: "racecar.jpg" }),
      { expiresAt: currentTimeInstant().add({ minutes: 1 }) },
    );
    travel(Duration.minutes(2));
    await t.get(url);
    t.assertResponse(":not_found");
  });

  it("single Byte Range", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(await createFileBlob({ filename: "racecar.jpg" })),
      { headers: { Range: "bytes=5-9" } },
    );
    t.assertResponse(":partial_content");
    expect(t.response.headers.get("Content-Length")).toBe("5");
    expect(t.response.headers.get("Content-Range")).toBe("bytes 5-9/1124062");
    expect(t.response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(t.response.body).toBe(" Exif");
  });

  it("invalid Byte Range", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(await createFileBlob({ filename: "racecar.jpg" })),
      { headers: { Range: "bytes=*/1234" } },
    );
    t.assertResponse(":range_not_satisfiable");
  });

  it("Byte Range is too big", async () => {
    await withStreamingChunkMaxSize(Numeric.kilobytes(1), async () => {
      await t.get(
        t.integrationSession.trailsStorageProxyUrl(
          await createFileBlob({ filename: "racecar.jpg" }),
        ),
        { headers: { Range: "bytes=0-" } },
      );
      t.assertResponse(":range_not_satisfiable");
    });
  });

  it("Byte Range is too big overall", async () => {
    await withStreamingChunkMaxSize(Numeric.bytes(8), async () => {
      await t.get(
        t.integrationSession.trailsStorageProxyUrl(
          await createFileBlob({ filename: "racecar.jpg" }),
        ),
        { headers: { Range: "bytes=0-5,6-12" } },
      );
      t.assertResponse(":range_not_satisfiable");
    });
  });

  it("multiple Byte Ranges", async () => {
    const previousStreamingMaxRanges = ActiveStorage.streamingMaxRanges();
    ActiveStorage.setStreamingMaxRanges(2);

    try {
      const boundary = SecureRandom.hex();
      await stub(SecureRandom, "hex", boundary, [], async () => {
        await t.get(
          t.integrationSession.trailsStorageProxyUrl(
            await createFileBlob({ filename: "racecar.jpg" }),
          ),
          { headers: { Range: "bytes=5-9,13-17" } },
        );
        t.assertResponse(":partial_content");
        expect(t.response.headers.get("Content-Length")).toBe("252");
        expect(t.response.headers.get("Content-Type")).toBe(
          `multipart/byteranges; boundary=${boundary}`,
        );
        expect(t.response.body).toBe(
          [
            "",
            `--${boundary}`,
            "Content-Type: image/jpeg",
            "Content-Range: bytes 5-9/1124062",
            "",
            " Exif",
            `--${boundary}`,
            "Content-Type: image/jpeg",
            "Content-Range: bytes 13-17/1124062",
            "",
            "I*\u0000\b\u0000",
            `--${boundary}--`,
            "",
          ].join("\r\n"),
        );
      });
    } finally {
      ActiveStorage.setStreamingMaxRanges(previousStreamingMaxRanges);
    }
  });

  it("uses a Live::Response", async () => {
    const request = ControllerTestRequest.create({});
    expect(
      await (
        ProxyController as unknown as { makeResponseBang(r: unknown): unknown }
      ).makeResponseBang(request),
    ).toBeInstanceOf(ActionController.LiveResponse);
  });

  it("sessions are disabled", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(await createFileBlob({ filename: "racecar.jpg" })),
    );
    expect(
      hashAref(t.request.sessionOptions, "skip"),
      "Expected request.session_options[:skip] to be true",
    ).toBeTruthy();
  });

  it("a session cookie under a rotated secret is not rewritten", async () => {
    const oldKeyGenerator = new KeyGenerator("old secret key base", { iterations: 1000 });
    const oldSecret = oldKeyGenerator.generateKey("authenticated encrypted cookie", 32);
    const application = TopLevel.Trails!.application! as unknown as typeof app;
    const sessionKey = application.config.sessionOptions.key as string;

    const oldCookieJar = new ActionDispatch.Request({
      ...application.envConfig(),
      "action_dispatch.key_generator": oldKeyGenerator,
    }).cookieJar();
    oldCookieJar.encrypted.set(sessionKey, { value: { session_id: SecureRandom.hex(16) } });

    const rotations = new RotationConfiguration();
    rotations.rotate("encrypted", oldSecret);

    await withEnvConfig({ "action_dispatch.cookies_rotations": rotations }, async () => {
      await t.get(
        t.integrationSession.trailsStorageProxyUrl(
          await createFileBlob({ filename: "racecar.jpg" }),
        ),
        { headers: { Cookie: `${sessionKey}=${RackUtils.escape(oldCookieJar.get(sessionKey))}` } },
      );
    });

    t.assertResponse(":success");
    expect(t.response.headers.get("Set-Cookie")).toBeUndefined();
  });

  it("rails_storage_proxy include Content-Length header", async () => {
    (
      TopLevel.Trails!.application! as unknown as typeof app
    ).config.activeStorage.resolveModelToRoute = "trails_storage_proxy";
    const blob = await createFileBlob({ filename: "racecar.jpg" });

    await t.get(t.integrationSession.trailsStorageProxyUrl(blob));

    t.assertResponse(":success");
    expect(
      t.response.headers.get("Content-Length"),
      "Content-Length header should be included in proxy mode",
    ).not.toBeNull();
    expect(
      t.response.headers.get("Content-Length"),
      "Content-Length header should match blob size",
    ).toEqual(String(blob.byte_size));
  });
});

describe("ActiveStorage::Blobs::ExpiringProxyControllerTest", () => {
  let t: Session;
  let oldUrlsExpireIn: Duration | null;

  beforeEach(({ task }) => {
    ActiveStorage.verifier = new MessageVerifier("Testing");
    t = integrationTest(task.name);
    oldUrlsExpireIn = ActiveStorage.urlsExpireIn;
    ActiveStorage.urlsExpireIn = Duration.minutes(1);
  });

  afterEach(() => {
    ActiveStorage.urlsExpireIn = oldUrlsExpireIn;
    travelBack();
  });

  it("signed ID within expiration date", async () => {
    await t.get(
      t.integrationSession.trailsStorageProxyUrl(await createFileBlob({ filename: "racecar.jpg" })),
    );
    t.assertResponse(":success");
  });

  it("Expired signed ID", async () => {
    const url = t.integrationSession.trailsStorageProxyUrl(
      await createFileBlob({ filename: "racecar.jpg" }),
    );
    travel(Duration.minutes(2));
    await t.get(url);
    t.assertResponse(":not_found");
  });
});
