import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import "../versions/post-version.js";

export class Post extends ApplicationRecord {
  declare title: string | null;
  declare content: string | null;

  static {
    constSet(TopLevel, "Post", this);
    this.hasPaperTrail({ versions: { className: "PostVersion" } });
  }
}
