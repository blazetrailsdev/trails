export class UiAction extends Base {
  declare static clicks: () => import("@blazetrails/activerecord").Relation<UiAction>;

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

  private static hidden() {}

  static limitDefault = 5;

  label() {
    return "label";
  }
}
export interface UiAction {
  constructor: typeof UiAction;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    clicks(this: import("@blazetrails/activerecord").Relation<UiAction, boolean> | import("@blazetrails/activerecord").CollectionProxy<UiAction>): import("@blazetrails/activerecord").Relation<UiAction>;
  }
  interface RelationClassMethods {
    ofKind(this: import("@blazetrails/activerecord").Relation<UiAction, boolean> | import("@blazetrails/activerecord").CollectionProxy<UiAction>, ...args: Parameters<(typeof UiAction)["ofKind"]>): ReturnType<(typeof UiAction)["ofKind"]>;
    latest(this: import("@blazetrails/activerecord").Relation<UiAction, boolean> | import("@blazetrails/activerecord").CollectionProxy<UiAction>, ...args: Parameters<(typeof UiAction)["latest"]>): ReturnType<(typeof UiAction)["latest"]>;
  }
}
