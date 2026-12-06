import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveStorage } from "@blazetrails/activestorage";
import { Current } from "@blazetrails/activestorage/app/models/active-storage/current.js";
import { fixturesAll } from "../test-helper.js";

type Json = Record<string, unknown>;

describe("BlobTest", () => {
  fixturesAll();

  let wasUrlOptions: Record<string, unknown> | null;

  beforeEach(() => {
    [wasUrlOptions, Current.urlOptions] = [Current.urlOptions, {}];
  });

  afterEach(() => {
    Current.urlOptions = wasUrlOptions;
  });

  it("as_json does not include preview URL for non-previewable attachments", async () => {
    const blob = await createBlob("example.jpg", "image/jpeg");
    expect(Object.hasOwn(blob.asJson() as Json, "previewable")).toBeFalsy();
    expect(Object.hasOwn(blob.asJson() as Json, "url")).toBeFalsy();
  });

  it("as_json includes preview URL", async () => {
    const blob = await createBlob("example.pdf", "application/pdf");

    expect((blob.asJson() as Json)["previewable"]).toBeTruthy();
    expect((blob.asJson() as Json)["url"]).toMatch(
      /^\/trails\/active_storage\/representations\/redirect\//,
    );
  });

  it("as_json includes preview URL includes script_name if present", async () => {
    Current.urlOptions!["host"] = "example.org";
    Current.urlOptions!["scriptName"] = "/foo";

    const blob = await createBlob("example.pdf", "application/pdf");

    expect((blob.asJson() as Json)["previewable"]).toBeTruthy();
    expect((blob.asJson() as Json)["url"]).toMatch(
      /^\/foo\/trails\/active_storage\/representations\/redirect\//,
    );
  });
});

async function createBlob(filename: string, contentType: string) {
  return await (
    ActiveStorage.Blob as unknown as {
      createBang(attributes: object): Promise<{ asJson(options?: unknown): unknown }>;
    }
  ).createBang({
    filename: filename,
    content_type: contentType,
    checksum: "abc123",
    byte_size: 1024,
  });
}
