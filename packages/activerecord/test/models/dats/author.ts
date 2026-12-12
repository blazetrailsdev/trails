import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import type { AssociationProxy } from "../../../lib/associations/collection-proxy.js";
import { DATS } from "./namespace.js";
import type { DATSAuthorFavorite } from "./author-favorite.js";
import type { DATSComment } from "./comment.js";
import type { DATSPost } from "./post.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DATSAuthor extends Base {
  declare posts: AssociationProxy<DATSPost>;
  declare deprecatedPosts: AssociationProxy<DATSPost>;
  declare comments: AssociationProxy<DATSComment>;
  declare deprecatedHasManyThrough: AssociationProxy<DATSComment>;
  declare deprecatedThrough: AssociationProxy<DATSComment>;
  declare deprecatedSource: AssociationProxy<DATSComment>;
  declare deprecatedAll: AssociationProxy<DATSComment>;
  declare authorFavorites: AssociationProxy<DATSAuthorFavorite>;
  declare deprecatedAuthorFavorites: AssociationProxy<DATSAuthorFavorite>;
  declare deprecatedNested: AssociationProxy<DATSAuthorFavorite>;

  static {
    constSet(DATS, "Author", this);
    DescendantsTracker.registerSubclass(Base, this);
  }

  static {
    this.hasMany("posts", { className: "DATS::Post", dependent: "destroy" });
    this.hasMany("deprecatedPosts", {
      className: "DATS::Post",
      dependent: "destroy",
      deprecated: true,
    });

    this.hasMany("comments", { through: "posts", className: "DATS::Comment", source: "comments" });

    this.hasMany("deprecatedHasManyThrough", {
      through: "posts",
      className: "DATS::Comment",
      source: "comments",
      deprecated: true,
    });
    this.hasMany("deprecatedThrough", {
      through: "deprecatedPosts",
      className: "DATS::Comment",
      source: "comments",
    });
    this.hasMany("deprecatedSource", {
      through: "posts",
      className: "DATS::Comment",
      source: "deprecatedComments",
    });
    this.hasMany("deprecatedAll", {
      through: "deprecatedPosts",
      className: "DATS::Comment",
      source: "deprecatedComments",
      deprecated: true,
    });

    this.hasMany("authorFavorites", { className: "DATS::AuthorFavorite" });
    this.hasMany("deprecatedAuthorFavorites", {
      className: "DATS::AuthorFavorite",
      deprecated: true,
    });
    this.hasMany("deprecatedNested", {
      through: "posts",
      className: "DATS::AuthorFavorite",
      source: "authorFavorites",
    });

    this.hasOne("post");
    this.hasOne("deprecatedPost", { className: "DATS::Post", deprecated: true });
    this.hasOne("comment", { through: "post", className: "DATS::Comment", source: "comment" });

    this.hasOne("deprecatedHasOneThrough", {
      through: "post",
      className: "DATS::Comment",
      source: "comment",
      deprecated: true,
    });
    this.hasOne("deprecatedThrough1", {
      through: "deprecatedPost",
      className: "DATS::Comment",
      source: "comment",
    });
    this.hasOne("deprecatedSource1", {
      through: "post",
      className: "DATS::Comment",
      source: "deprecatedComment",
    });
    this.hasOne("deprecatedAll1", {
      through: "deprecatedPost",
      className: "DATS::Comment",
      source: "deprecatedComment",
      deprecated: true,
    });

    this.hasOne("authorFavorite", { className: "DATS::AuthorFavorite" });
    this.hasOne("deprecatedAuthorFavorite", {
      className: "DATS::AuthorFavorite",
      deprecated: true,
    });
    this.hasOne("deprecatedNested1", {
      through: "post",
      className: "DATS::AuthorFavorite",
      source: "authorFavorite",
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DATSAuthor {
  get post(): Base | null | Promise<Base | null>;
  set post(value: Base | null);
  get deprecatedPost(): DATSPost | null | Promise<DATSPost | null>;
  set deprecatedPost(value: DATSPost | null);
  get comment(): DATSComment | null | Promise<DATSComment | null>;
  set comment(value: DATSComment | null);
  get deprecatedHasOneThrough(): DATSComment | null | Promise<DATSComment | null>;
  set deprecatedHasOneThrough(value: DATSComment | null);
  get deprecatedThrough1(): DATSComment | null | Promise<DATSComment | null>;
  set deprecatedThrough1(value: DATSComment | null);
  get deprecatedSource1(): DATSComment | null | Promise<DATSComment | null>;
  set deprecatedSource1(value: DATSComment | null);
  get deprecatedAll1(): DATSComment | null | Promise<DATSComment | null>;
  set deprecatedAll1(value: DATSComment | null);
  get authorFavorite(): DATSAuthorFavorite | null | Promise<DATSAuthorFavorite | null>;
  set authorFavorite(value: DATSAuthorFavorite | null);
  get deprecatedAuthorFavorite(): DATSAuthorFavorite | null | Promise<DATSAuthorFavorite | null>;
  set deprecatedAuthorFavorite(value: DATSAuthorFavorite | null);
  get deprecatedNested1(): DATSAuthorFavorite | null | Promise<DATSAuthorFavorite | null>;
  set deprecatedNested1(value: DATSAuthorFavorite | null);
}
