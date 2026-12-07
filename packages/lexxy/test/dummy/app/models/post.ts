import type {} from "@blazetrails/actiontext/attribute.js";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import type { RichText } from "@blazetrails/actiontext/rich-text.js";
import { ApplicationRecord } from "./application-record.js";

export class Post extends ApplicationRecord {
  declare title: string | null;
  declare body: RichText | null;
  declare richTextBody: RichText | null | Promise<RichText | null>;

  static {
    this.hasRichText("body");
  }
}
constSet(TopLevel, "Post", Post);
