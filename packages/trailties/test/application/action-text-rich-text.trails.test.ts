import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { constDefined, constGet, include, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "../../lib/trails.js";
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

  it("ActionText::EncryptedRichText is seated by a reload that gives a model one", async () => {
    const note = (encrypted: boolean) =>
      t.appFile(
        "app/models/note.ts",
        `import { ApplicationRecord } from "./application-record.ts";
export class Note extends ApplicationRecord {
  static {
    this.hasRichText("body", { encrypted: ${encrypted} });
  }
}
`,
      );
    await note(false);
    await t.addToEnvConfig("development", "this.config.enableReloading = true;");
    await t.app("development");
    expect(constDefined(TopLevel, "ActionText::EncryptedRichText")).toBe(false);

    await note(true);
    const { reloader } = Trails.application!;
    reloader.check = () => true;
    await reloader.wrap(() => {
      expect(constDefined(TopLevel, "ActionText::EncryptedRichText")).toBe(true);
    });
  });
});
