import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class PostWithStatus extends ApplicationRecord {
  declare status: string | null;
  declare isPublished: () => boolean;
  declare publishedBang: () => Promise<true>;
  declare archivedBang: () => Promise<true>;

  static {
    constSet(TopLevel, "PostWithStatus", this);
    this.hasPaperTrail();
    this.enum("status", { draft: 0, published: 1, archived: 2 });
  }
}
