export class Article extends Base {
  declare isDraftStatus: () => boolean;
  declare draftStatusBang: () => Promise<true | undefined>;
  declare static draftStatus: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static notDraftStatus: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare isPublishedStatus: () => boolean;
  declare publishedStatusBang: () => Promise<true | undefined>;
  declare static publishedStatus: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static notPublishedStatus: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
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
  id: string | number | bigint | null | undefined;
  constructor: typeof Article;
}


Article.enum("status", { draft: 0, published: 1 }, { suffix: true });
declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    draftStatus<__Relation extends { _take?: Article | { _retypes(): Article } | null; model: abstract new (...args: any[]) => Article | (import("@blazetrails/activerecord").Base & { _retypes(): Article }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    notDraftStatus<__Relation extends { _take?: Article | { _retypes(): Article } | null; model: abstract new (...args: any[]) => Article | (import("@blazetrails/activerecord").Base & { _retypes(): Article }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    publishedStatus<__Relation extends { _take?: Article | { _retypes(): Article } | null; model: abstract new (...args: any[]) => Article | (import("@blazetrails/activerecord").Base & { _retypes(): Article }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    notPublishedStatus<__Relation extends { _take?: Article | { _retypes(): Article } | null; model: abstract new (...args: any[]) => Article | (import("@blazetrails/activerecord").Base & { _retypes(): Article }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
