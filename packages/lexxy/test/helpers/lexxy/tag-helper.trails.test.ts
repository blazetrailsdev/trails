/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case.js";
import { ContentHelper } from "@blazetrails/actiontext/app/helpers/action-text/content-helper.js";
import { block } from "@blazetrails/ruby-compat";
import { fixturesAll } from "../../test-helper.js";

class TagHelperTest extends TestCase {}
(TagHelperTest as any).helper(ContentHelper);

describe("Lexxy::TagHelper data attributes", () => {
  fixturesAll();
  let tc: Record<string, any>;

  beforeEach(async ({ task }) => {
    tc = new TagHelperTest(task.name);
    await tc.beforeSetup();
    tc.setup();
  });

  it("renders the direct upload url and the blob url template", async () => {
    await tc.render({ inline: '<%= await lexxyRichTextareaTag("body", "") %>\n' });

    tc.assertDom(
      "lexxy-editor",
      { count: 1 },
      block(([editor]: any[]) => {
        expect(editor.get("data-direct-upload-url")).toBe(
          "http://test.host/trails/active_storage/direct_uploads",
        );
        expect(editor.get("data-blob-url-template")).toBe(
          "http://test.host/trails/active_storage/blobs/redirect/:signed_id/:filename",
        );
      }),
    );
  });
});
