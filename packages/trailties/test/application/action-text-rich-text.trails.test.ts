import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { constDefined, constGet, include, TopLevel } from "@blazetrails/ruby-compat";
import type { Generation, Rack } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

interface ActionTextRichTextTrailsTest extends Generation, Rack {}
class ActionTextRichTextTrailsTest extends TestCase {}
include(ActionTextRichTextTrailsTest, Isolation);
registerSpecType(/^ActionTextRichTextTrailsTest$/, ActionTextRichTextTrailsTest);

describe("ActionTextRichTextTrailsTest", { timeout: 120_000 }, () => {
  let t: ActionTextRichTextTrailsTest;

  beforeEach(async () => {
    t = new ActionTextRichTextTrailsTest("test");
    await t.buildApp();
  });

  afterEach(async () => {
    await t.teardownApp();
  });

  it("ActionText::RichText is seated by boot, before any model asks for it", async () => {
    await t.app("development");

    const RichText = constGet(TopLevel, "ActionText::RichText") as { tableName: string };
    expect(RichText.tableName).toBe("action_text_rich_texts");
    expect(constDefined(TopLevel, "ActionText::EncryptedRichText")).toBe(false);
  });

  it("encrypting a model whose rich text is not encrypted loads the constant and skips it", async () => {
    await t.app("development");
    const { ActionText } = TopLevel as unknown as {
      ActionText: { RichText: new () => object; EncryptedRichText?: unknown };
    };
    const { Encryption } = await import("@blazetrails/actiontext/encryption.js");
    expect(ActionText.EncryptedRichText).toBeUndefined();
    class Post {
      static richTextAssociationNames = () => ["richTextBody"];
      richTextBody = Promise.resolve(new ActionText.RichText());
    }

    expect(await Encryption.encryptableRichTexts.call(new Post() as never)).toEqual([]);
    expect(ActionText.EncryptedRichText).toBeDefined();
  });

  it("ActionText::EncryptedRichText is seated by boot for a model that has one", async () => {
    await t.appFile(
      "app/models/note.ts",
      `import { ApplicationRecord } from "./application-record.ts";
export class Note extends ApplicationRecord {
  static {
    this.hasRichText("body", { encrypted: true });
  }
}
`,
    );
    await t.app("development");

    const EncryptedRichText = constGet(TopLevel, "ActionText::EncryptedRichText") as {
      tableName: string;
    };
    expect(EncryptedRichText.tableName).toBe("action_text_rich_texts");
  });
});
