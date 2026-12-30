export class Article extends Base {
  declare isDraft: () => boolean;
  declare draftBang: () => Promise<true | undefined>;
  declare static draft: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static notDraft: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare isPublished: () => boolean;
  declare publishedBang: () => Promise<true | undefined>;
  declare static published: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static notPublished: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare protected _isAArticle: void;

  static {
    this.attribute("status", "integer");
  }
}
export interface Article {
  get status(): "draft" | "published";
  set status(value: "draft" | "published" | 0 | 1);
  statusPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChange(): ["draft" | "published", "draft" | "published"] | null;
  statusWillChange(): unknown;
  statusWas(): "draft" | "published";
  statusPreviousChange(): ["draft" | "published", "draft" | "published"] | null;
  statusPreviouslyWas(): "draft" | "published";
  restoreStatus(): void;
  clearStatusChange(): void;
  isSavedChangeToStatus(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToStatus(): ["draft" | "published", "draft" | "published"] | null;
  statusBeforeLastSave(): "draft" | "published";
  isWillSaveChangeToStatus(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChangeToBeSaved(): ["draft" | "published", "draft" | "published"] | null;
  statusInDatabase(): "draft" | "published";
  constructor: typeof Article;
}


Article.enum("status", { draft: 0, published: 1 });
declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    draft<__Record extends __Model, __Model extends Article>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    notDraft<__Record extends __Model, __Model extends Article>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    published<__Record extends __Model, __Model extends Article>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    notPublished<__Record extends __Model, __Model extends Article>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
