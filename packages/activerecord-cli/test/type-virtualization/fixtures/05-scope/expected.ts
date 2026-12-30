export class Post extends Base {
  declare static published: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static recent: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, limit: number): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, limit: number): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isAPost: void;

  static {
    this.scope("published", function (this: any) {
      return this.where({ published: true });
    });
    this.scope("recent", function (this: any, limit: number) {
      return this.order("created_at").limit(limit);
    });
  }
}
export interface Post {
  constructor: typeof Post;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    published<__Relation extends { _take?: Post | null; model: abstract new (...args: any[]) => Post }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    recent<__Relation extends { _take?: Post | null; model: abstract new (...args: any[]) => Post }>(this: __Relation, limit: number): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
