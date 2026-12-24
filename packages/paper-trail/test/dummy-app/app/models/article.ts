import { constSet } from "@blazetrails/ruby-compat/include";
import { isPresent } from "@blazetrails/activesupport";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Article extends ApplicationRecord {
  declare title: string | null;
  declare content: string | null;
  declare abstract: string | null;
  declare file_upload: string | null;

  static {
    constSet(TopLevel, "Article", this);
    this.hasPaperTrail({
      ignore: [
        "title",
        {
          abstract: (obj: Article) => ["ignore abstract", "Other abstract"].includes(obj.abstract!),
        },
      ],
      only: ["content", { abstract: (obj: Article) => isPresent(obj.abstract) }],
      skip: ["file_upload"],
      meta: {
        answer: 42,
        action: ":actionDataProviderMethod",
        question: () => `31 + 11 = ${31 + 11}`,
        article_id: (article: Article) => article.id,
        title: ":title",
      },
    });
  }

  actionDataProviderMethod(): string {
    return String(rbObjId(this));
  }
}
