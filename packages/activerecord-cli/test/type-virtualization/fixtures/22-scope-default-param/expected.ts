export class Topic extends Base {
  declare static withKwargs: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, approved?: boolean): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, approved?: boolean): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static limited: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, limit: number, offset?: number): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, limit: number, offset?: number): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static named: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, name?: string): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, name?: string): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static typedRest: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, ...ids: number[]): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, ...ids: number[]): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static untypedRest: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, ...args: unknown[]): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class, ...args: unknown[]): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isATopic: void;

  static {
    this.scope("withKwargs", function (this: any, approved = false) {
      return this.where({ approved });
    });
    this.scope("limited", function (this: any, limit: number, offset = 0) {
      return this.limit(limit).offset(offset);
    });
    this.scope("named", function (this: any, name = "draft") {
      return this.where({ name });
    });
    this.scope("typedRest", function (this: any, ...ids: number[]) {
      return this.where({ id: ids });
    });
    this.scope("untypedRest", function (this: any, ...args: unknown[]) {
      return this.where({ args });
    });
  }
}
export interface Topic {
  constructor: typeof Topic;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    withKwargs<__Record extends __Model, __Model extends Topic>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }, approved?: boolean): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    limited<__Record extends __Model, __Model extends Topic>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }, limit: number, offset?: number): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    named<__Record extends __Model, __Model extends Topic>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }, name?: string): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    typedRest<__Record extends __Model, __Model extends Topic>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }, ...ids: number[]): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    untypedRest<__Record extends __Model, __Model extends Topic>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }, ...args: unknown[]): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
