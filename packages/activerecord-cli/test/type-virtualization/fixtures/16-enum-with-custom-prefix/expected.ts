export class Task extends Base {
  declare isTierLow: () => boolean;
  declare tierLowBang: () => Promise<true | undefined>;
  declare static tierLow: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static notTierLow: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare isTierHigh: () => boolean;
  declare tierHighBang: () => Promise<true | undefined>;
  declare static tierHigh: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static notTierHigh: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare protected _isATask: void;

  static {
    this.attribute("status", "integer");
    this.enum("status", { low: 0, high: 1 }, { prefix: "tier" });
  }
}
export interface Task {
  get status(): "low" | "high";
  set status(value: "low" | "high" | 0 | 1);
  statusPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChange(): ["low" | "high", "low" | "high"] | null;
  statusWillChange(): unknown;
  statusWas(): "low" | "high";
  statusPreviousChange(): ["low" | "high", "low" | "high"] | null;
  statusPreviouslyWas(): "low" | "high";
  restoreStatus(): void;
  clearStatusChange(): void;
  isSavedChangeToStatus(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToStatus(): ["low" | "high", "low" | "high"] | null;
  statusBeforeLastSave(): "low" | "high";
  isWillSaveChangeToStatus(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  statusChangeToBeSaved(): ["low" | "high", "low" | "high"] | null;
  statusInDatabase(): "low" | "high";
  constructor: typeof Task;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    tierLow<__Record extends __Model, __Model extends Task>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    notTierLow<__Record extends __Model, __Model extends Task>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    tierHigh<__Record extends __Model, __Model extends Task>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    notTierHigh<__Record extends __Model, __Model extends Task>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
