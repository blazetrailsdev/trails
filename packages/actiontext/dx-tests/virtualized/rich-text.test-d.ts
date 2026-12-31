import { Base } from "@blazetrails/activerecord";
import { Content } from "@blazetrails/actiontext";
import type { RichText } from "@blazetrails/actiontext/rich-text.js";
import { describe, expectTypeOf, it } from "vitest";

class Message extends Base {
  static {
    this.hasRichText("content");
    this.hasRichText("notes", { encrypted: true });
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :encrypt
    this.hasRichText("body", { encrypt: true });
  }
}

describe("hasRichText", () => {
  it("is declared on the model", () => {
    const message = new Message();
    expectTypeOf(message.content).toEqualTypeOf<RichText>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'contents' for a Message
    void message.contents;
  });
});

describe("Content", () => {
  it("answers its text and links", async () => {
    const content = await Content.new("<h1>Hi</h1>");
    expectTypeOf(await content.toPlainText()).toEqualTypeOf<string>();
    expectTypeOf(content.links()).toEqualTypeOf<string[]>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'plain_text' for a Content
    content.plainText();
  });
});
