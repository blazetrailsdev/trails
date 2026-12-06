/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case.js";
import { htmlDocumentFragment } from "@blazetrails/actionview/rails-dom-testing/testing.js";
import { ContentHelper } from "@blazetrails/actiontext/app/helpers/action-text/content-helper.js";
import { htmlSafe } from "@blazetrails/activesupport";
import { block } from "@blazetrails/ruby-compat";
import { Lexxy } from "../../../lib/lexxy.js";
import { fixturesAll } from "../../test-helper.js";

type Tc = Record<string, any>;

class TagHelperTest extends TestCase {}
(TagHelperTest as any).helper(ContentHelper);

const fragment = (text: unknown) => htmlDocumentFragment().parse(String(text ?? ""));

describe("Lexxy::TagHelperTest", () => {
  const fx = fixturesAll() as Tc;
  let tc: Tc;

  beforeEach(async ({ task, skip }) => {
    tc = new TagHelperTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    if (Lexxy.isSupportsEditorAdapter())
      skip("lexxy_rich_textarea_tag is not available when using the ActionText::Editor adapter");
  });

  it("#lexxy_rich_textarea_tag renders <action-text-attachment> elements", async () => {
    const post = await fx.posts("hello_james");
    await post.richTextBody;
    await tc.render({
      inline: '<%= await lexxyRichTextareaTag("body", post.body) %>\n',
      locals: { post },
    });

    const james = await fx.people("james");
    tc.assertDom(
      "lexxy-editor",
      { count: 1 },
      block(([lexxyEditor]: any[]) => {
        tc.assertDom(
          fragment(lexxyEditor.get("value")),
          "*",
          block((value: any) => {
            const attachment = value.at("action-text-attachment");

            expect(value.text()).toBe("Hello ");
            expect(JSON.parse(attachment.get("content"))).toBe(
              `<bc-mention gid="${james.toGid()}"><em>James Anderson</em> (<strong>JA</strong>)</bc-mention>`,
            );
            expect(attachment.get("content-type")).toBe("application/vnd.actiontext.mention");
          }),
        );
      }),
    );
  });

  it("#lexxy_rich_textarea_tag renders passed in value", async () => {
    await tc.render({
      inline: '<%= await lexxyRichTextareaTag("body", "<p>Sample Content</p>") %>\n',
    });
    tc.assertDom(
      "lexxy-editor",
      { count: 1 },
      block(([lexxyEditor]: any[]) => {
        expect(lexxyEditor.get("value")).toBe("<p>Sample Content</p>");
      }),
    );
  });

  it("#lexxy_rich_textarea_tag preserves HTML entities in code blocks", async () => {
    const codeHtml = htmlSafe('<pre data-language="html">&lt;div&gt;test&lt;/div&gt;</pre>');

    await tc.render({
      inline: '<%= await lexxyRichTextareaTag("body", codeHtml) %>\n',
      locals: { codeHtml },
    });

    tc.assertDom(
      "lexxy-editor",
      { count: 1 },
      block(([lexxyEditor]: any[]) => {
        const value = lexxyEditor.get("value");
        expect(value).toContain("&lt;div&gt;");
        expect(value).not.toContain("<div>");
      }),
    );
  });
});
