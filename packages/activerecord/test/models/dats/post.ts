import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import type { AssociationProxy } from "../../../lib/associations/collection-proxy.js";
import { DATS } from "./namespace.js";
import type { DATSAuthorFavorite } from "./author-favorite.js";
import type { DATSComment } from "./comment.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DATSPost extends Base {
  declare comments: AssociationProxy<DATSComment>;
  declare deprecatedComments: AssociationProxy<DATSComment>;
  declare authorFavorites: AssociationProxy<DATSAuthorFavorite>;

  static {
    constSet(DATS, "Post", this);
    DescendantsTracker.registerSubclass(Base, this);
  }

  static {
    this.inheritanceColumn = null;

    this.belongsTo("author");

    this.hasMany("comments", { className: "DATS::Comment" });
    this.hasMany("deprecatedComments", { className: "DATS::Comment", deprecated: true });

    this.hasMany("authorFavorites", {
      through: "author",
      className: "DATS::AuthorFavorite",
      source: "deprecatedAuthorFavorites",
    });

    this.hasOne("comment", { className: "DATS::Comment" });
    this.hasOne("deprecatedComment", { className: "DATS::Comment", deprecated: true });
    this.hasOne("authorFavorite", {
      through: "author",
      className: "DATS::AuthorFavorite",
      source: "deprecatedAuthorFavorite",
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DATSPost {
  get author(): Base | null | Promise<Base | null>;
  set author(value: Base | null);
  get comment(): DATSComment | null | Promise<DATSComment | null>;
  set comment(value: DATSComment | null);
  get deprecatedComment(): DATSComment | null | Promise<DATSComment | null>;
  set deprecatedComment(value: DATSComment | null);
  get authorFavorite(): DATSAuthorFavorite | null | Promise<DATSAuthorFavorite | null>;
  set authorFavorite(value: DATSAuthorFavorite | null);
}
