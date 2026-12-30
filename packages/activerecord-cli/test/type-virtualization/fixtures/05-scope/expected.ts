export class Post extends Base {
  declare static published: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static recent: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }, limit: number): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }, limit: number): import("@blazetrails/activerecord").Relation<__Model> };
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
    published<__Record extends __Model, __Model extends Post>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    recent<__Record extends __Model, __Model extends Post>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }, limit: number): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
