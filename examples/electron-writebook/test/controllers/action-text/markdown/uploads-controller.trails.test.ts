import { beforeEach, describe, expect, it } from "vitest";
import {
  ApplicationIntegrationTest,
  fixture,
  fixtureFileUpload,
  loadFixtures,
} from "../../../test-helper.ts";
import type { Page } from "../../../../app/models/page.ts";
import { Markdown } from "../../../../lib/trails-ext/action-text-markdown.ts";

describe("ActionText::Markdown::UploadsController", () => {
  let t: ApplicationIntegrationTest;

  beforeEach(async () => {
    await loadFixtures();
    t = new ApplicationIntegrationTest(expect.getState().currentTestName!);
    await t.signIn("kevin");
  });

  it("renders the uploaded file as JSON", async () => {
    const page = (await fixture<Page>("pages", "welcome")) as unknown as {
      toSignedGlobalId(options: object): { toString(): string };
    };
    const recordGid = page.toSignedGlobalId({ for: Markdown.UPLOADS_SIGNED_ID_PURPOSE });
    await t.post("/uploads", {
      params: {
        record_gid: recordGid.toString(),
        attribute_name: "body",
        file: await fixtureFileUpload("reading.webp", "image/webp"),
      },
    });

    t.assertResponse(":created");
    expect(t.response.headers.get("content-type")).toMatch("application/json");
    const body = JSON.parse(t.response.body) as Record<string, string>;
    expect(Object.keys(body)).toEqual(["message", "fileName", "mimetype", "fileUrl"]);
    expect(body).toMatchObject({
      message: "File uploaded successfully",
      fileName: "reading.webp",
      mimetype: "image/webp",
    });
    expect(body.fileUrl).toMatch(/^\/u\/reading-\w+\.webp$/);
  });
});
