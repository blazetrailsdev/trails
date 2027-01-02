export class UiAction extends Base {
  declare static clicks: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isAUiAction: void;

  static {
    this.scope("clicks", function (this: any) {
      return this.where({ kind: "click" });
    });
  }

  static ofKind(kind: string) {
    return this.where({ kind });
  }

  static async latest(): Promise<UiAction | null> {
    return this.all().last();
  }

  static sorted<T extends typeof UiAction>(this: T, direction = "desc"): Relation<InstanceType<T>> {
    return this.order({ id: direction });
  }

  private static hidden() {}

  static limitDefault = 5;

  label() {
    return "label";
  }
}
export interface UiAction {
  id: string | number | bigint | null | undefined;
  constructor: typeof UiAction;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    clicks<__Relation extends { _take?: UiAction | { _retypes(): UiAction } | null; model: abstract new (...args: any[]) => UiAction | (import("@blazetrails/activerecord").Base & { _retypes(): UiAction }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
  interface RelationClassMethods {
    ofKind(this: { _take?: UiAction | { _retypes(): UiAction } | null }, kind: string): ReturnType<typeof UiAction.ofKind>;
    latest(this: { _take?: UiAction | { _retypes(): UiAction } | null }): Promise<UiAction | null>;
    sorted<__Record extends UiAction, T extends typeof UiAction = (typeof UiAction & (new (attributes?: any) => __Record) & { prototype: __Record }) extends ((infer T extends typeof UiAction)) ? T : never>(this: { _take?: __Record | null }, direction?: Parameters<typeof UiAction.sorted<T>>[0]): Relation<InstanceType<T>>;
  }
}
