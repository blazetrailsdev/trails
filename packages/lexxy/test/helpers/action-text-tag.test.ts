/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case.js";
import { FormHelper } from "@blazetrails/actionview/helpers/form-helper.js";
import { RecordIdentifier } from "@blazetrails/actionview/record-identifier.js";
import { TagHelper } from "@blazetrails/actiontext/app/helpers/action-text/tag-helper.js";
import { include } from "@blazetrails/ruby-compat";
import { fixturesAll } from "../test-helper.js";

type Tc = Record<string, any>;

class ActionTextTagTest extends TestCase {
  get mainApp(): unknown {
    return (this as unknown as Tc).methodMissing("mainApp");
  }
}
include(ActionTextTagTest, TagHelper);
include(ActionTextTagTest, FormHelper);
include(ActionTextTagTest, RecordIdentifier);

describe("ActionTextTagTest", () => {
  const fx = fixturesAll() as Tc;
  let tc: Tc;

  beforeEach(async ({ task }) => {
    tc = new ActionTextTagTest(task.name);
    await tc.beforeSetup();
    tc.setup();
    tc.post = await fx.posts("hello_world");
    await tc.post.richTextBody;
  });

  it("rich_textarea renders with object (uses dom_id path)", async () => {
    tc.post = await fx.posts("hello_world");
    await tc.post.richTextBody;

    const html = String(await tc.richTextarea("post", "body"));

    expect(html).toMatch(/trix-editor|lexxy-editor/);
    expect(html).toMatch(/post\[body\]/);
  });

  it("rich_textarea renders with object and block (uses dom_id path)", async () => {
    tc.post = await fx.posts("hello_world");
    await tc.post.richTextBody;

    const html = String(
      await tc.richTextarea("post", "body", {}, () => "<lexxy-prompt>test</lexxy-prompt>"),
    );

    expect(html).toMatch(/trix-editor|lexxy-editor/);
    expect(html).toMatch(/post\[body\]/);
  });

  it("rich_textarea renders without object", async () => {
    const html = String(await tc.richTextarea("message", "content"));

    expect(html).toMatch(/trix-editor|lexxy-editor/);
    expect(html).toMatch(/message\[content\]/);
  });
});
