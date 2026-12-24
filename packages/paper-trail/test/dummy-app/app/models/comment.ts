import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import "../versions/comment-version.js";

export class Comment extends ApplicationRecord {
  declare content: string | null;

  static {
    constSet(TopLevel, "Comment", this);
    this.hasPaperTrail({ versions: { className: "CommentVersion" } });
  }
}
