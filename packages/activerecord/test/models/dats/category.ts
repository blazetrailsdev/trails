import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import type { AssociationProxy } from "../../../lib/associations/collection-proxy.js";
import { DATS } from "./namespace.js";
import type { DATSPost } from "./post.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DATSCategory extends Base {
  declare posts: AssociationProxy<DATSPost>;
  declare deprecatedPosts: AssociationProxy<DATSPost>;

  static {
    constSet(DATS, "Category", this);
    DescendantsTracker.registerSubclass(Base, this);
  }

  static {
    this.inheritanceColumn = null;

    this.hasAndBelongsToMany("posts", { className: "DATS::Post" });
    this.hasAndBelongsToMany("deprecatedPosts", { className: "DATS::Post", deprecated: true });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DATSCategory {
  setPosts(value: DATSPost[]): Promise<unknown>;
  setDeprecatedPosts(value: DATSPost[]): Promise<unknown>;
  postIds(): Promise<unknown[]>;
  deprecatedPostIds(): Promise<unknown[]>;
  "postIds="(ids: unknown[]): Promise<unknown>;
  "deprecatedPostIds="(ids: unknown[]): Promise<unknown>;
}
