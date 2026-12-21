import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { Blob, Current } from "@blazetrails/activestorage";
import { StringIO } from "@blazetrails/ruby-compat";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { URI } from "@blazetrails/ruby-compat/uri";
import { useIntegrationTest } from "../test-helper.ts";

describe("ActiveStorageAuthenticationTest", () => {
  const t = useIntegrationTest();
  let blob: Blob | null = null;

  beforeEach(() => {
    t().hostBang("once.campfire.test");
  });

  afterEach(async () => {
    await blob?.purge();
    blob = null;
  });

  const attachmentBytes = () => "hello!";

  const blobParams = () => ({
    blob: {
      filename: "quota.bin",
      byte_size: new TextEncoder().encode(attachmentBytes()).length,
      checksum: Digest.MD5.base64digest(attachmentBytes()),
      content_type: "application/octet-stream",
    },
  });

  const requestUri = (url: string) =>
    (URI.parse(url) as unknown as { requestUri(): string }).requestUri();

  it("direct upload metadata endpoint rejects anonymous callers", async () => {
    await t().get(t().newSessionUrl());
    t().assertResponse(":success");

    await assertNoDifference(
      async () => (await Blob.count()) as number,
      async () => {
        await t().post(t().trailsDirectUploadsUrl(), { params: blobParams(), as: ":json" });
      },
    );

    t().assertResponse(":unauthorized");
  });

  it("direct upload metadata endpoint allows authenticated users", async () => {
    await t().signIn("david");

    await assertDifference(
      async () => (await Blob.count()) as number,
      1,
      async () => {
        await t().post(t().trailsDirectUploadsUrl(), { params: blobParams(), as: ":json" });
      },
    );

    t().assertResponse(":success");
  });

  it("disk service upload endpoint rejects anonymous callers", async () => {
    await t().signIn("david");
    await t().post(t().trailsDirectUploadsUrl(), { params: blobParams(), as: ":json" });
    t().assertResponse(":success");
    const uploadPath = requestUri(
      (t().response.parsedBody() as unknown as { dig(...k: string[]): string }).dig(
        "direct_upload",
        "url",
      ),
    );

    const anonymous = t().openSession();
    anonymous.hostBang("once.campfire.test");
    await anonymous.put(uploadPath, {
      params: attachmentBytes(),
      headers: { "Content-Type": "application/octet-stream" },
    });

    expect(anonymous.status).toEqual(401);
  });

  it("disk service download endpoint stays public", async () => {
    Current.urlOptions = { host: "once.campfire.test", protocol: "https" };
    blob = await Blob.createAndUploadBang({
      io: new StringIO(attachmentBytes()),
      filename: "hi.txt",
      contentType: "text/plain",
    });
    const downloadPath = requestUri(await blob.url());

    const anonymous = t().openSession();
    anonymous.hostBang("once.campfire.test");
    await anonymous.get(downloadPath);

    expect(anonymous.status).toEqual(200);
    expect(anonymous.response.body).toEqual(attachmentBytes());
  });
});
