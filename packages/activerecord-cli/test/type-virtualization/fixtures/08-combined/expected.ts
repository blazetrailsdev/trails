export class Post extends Base {
  declare comments: import("@blazetrails/activerecord").AssociationProxy<Comment>;
  declare static published: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isAPost: void;

  static {
    this.attribute("title", "string");
    this.attribute("published", "boolean");
    this.belongsTo("author");
    this.hasMany("comments");
    this.scope("published", function (this: any) {
      return this.where({ published: true });
    });
  }
}
export interface Post {
  get title(): string;
  set title(value: string | number | boolean);
  titlePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  titleChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  titleChange(): [string, string] | null;
  titleWillChange(): unknown;
  titleWas(): string;
  titlePreviousChange(): [string, string] | null;
  titlePreviouslyWas(): string;
  restoreTitle(): void;
  clearTitleChange(): void;
  isSavedChangeToTitle(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToTitle(): [string, string] | null;
  titleBeforeLastSave(): string;
  isWillSaveChangeToTitle(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  titleChangeToBeSaved(): [string, string] | null;
  titleInDatabase(): string;
  get published(): boolean;
  set published(value: boolean | string | number);
  publishedPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  publishedChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  publishedChange(): [boolean, boolean] | null;
  publishedWillChange(): unknown;
  publishedWas(): boolean;
  publishedPreviousChange(): [boolean, boolean] | null;
  publishedPreviouslyWas(): boolean;
  restorePublished(): void;
  clearPublishedChange(): void;
  isSavedChangeToPublished(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToPublished(): [boolean, boolean] | null;
  publishedBeforeLastSave(): boolean;
  isWillSaveChangeToPublished(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  publishedChangeToBeSaved(): [boolean, boolean] | null;
  publishedInDatabase(): boolean;
  get author(): Author | null | import("@blazetrails/activerecord").AssociationNotLoaded<Author | null, ".includes('author') in the controller, typed Preloaded<Post, 'author'>">;
  set author(value: Author | null);
  id: string | number | bigint | null | undefined;
  constructor: typeof Post;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    published<__Relation extends { _take?: Post | { _retypes(): Post } | null; model: abstract new (...args: any[]) => Post | (import("@blazetrails/activerecord").Base & { _retypes(): Post }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
