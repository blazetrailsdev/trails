export class Conversation extends Base {
  declare isActive: () => boolean;
  declare activeBang: () => Promise<true | undefined>;
  declare static active: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static notActive: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare isArchived: () => boolean;
  declare archivedBang: () => Promise<true | undefined>;
  declare static archived: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static notArchived: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare protected _isAConversation: void;

  static {
    this.attribute("status", "integer");
  }
}
export interface Conversation {
  get status(): "active" | "archived";
  set status(value: "active" | "archived" | 0 | 1);
  statusPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChange(): ["active" | "archived", "active" | "archived"] | null;
  statusWillChange(): unknown;
  statusWas(): "active" | "archived";
  statusPreviousChange(): ["active" | "archived", "active" | "archived"] | null;
  statusPreviouslyWas(): "active" | "archived";
  restoreStatus(): void;
  clearStatusChange(): void;
  isSavedChangeToStatus(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToStatus(): ["active" | "archived", "active" | "archived"] | null;
  statusBeforeLastSave(): "active" | "archived";
  isWillSaveChangeToStatus(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChangeToBeSaved(): ["active" | "archived", "active" | "archived"] | null;
  statusInDatabase(): "active" | "archived";
  constructor: typeof Conversation;
}


Conversation.enum("status", ["active", "archived"]);
declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    active<__Record extends __Model, __Model extends Conversation>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    notActive<__Record extends __Model, __Model extends Conversation>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    archived<__Record extends __Model, __Model extends Conversation>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    notArchived<__Record extends __Model, __Model extends Conversation>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
