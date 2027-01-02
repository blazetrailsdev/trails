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
  id: string | number | bigint | null | undefined;
  constructor: typeof Topic;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    withKwargs<__Relation extends { _take?: Topic | { _retypes(): Topic } | null; model: abstract new (...args: any[]) => Topic | (import("@blazetrails/activerecord").Base & { _retypes(): Topic }) }>(this: __Relation, approved?: boolean): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    limited<__Relation extends { _take?: Topic | { _retypes(): Topic } | null; model: abstract new (...args: any[]) => Topic | (import("@blazetrails/activerecord").Base & { _retypes(): Topic }) }>(this: __Relation, limit: number, offset?: number): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    named<__Relation extends { _take?: Topic | { _retypes(): Topic } | null; model: abstract new (...args: any[]) => Topic | (import("@blazetrails/activerecord").Base & { _retypes(): Topic }) }>(this: __Relation, name?: string): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    typedRest<__Relation extends { _take?: Topic | { _retypes(): Topic } | null; model: abstract new (...args: any[]) => Topic | (import("@blazetrails/activerecord").Base & { _retypes(): Topic }) }>(this: __Relation, ...ids: number[]): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    untypedRest<__Relation extends { _take?: Topic | { _retypes(): Topic } | null; model: abstract new (...args: any[]) => Topic | (import("@blazetrails/activerecord").Base & { _retypes(): Topic }) }>(this: __Relation, ...args: unknown[]): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
