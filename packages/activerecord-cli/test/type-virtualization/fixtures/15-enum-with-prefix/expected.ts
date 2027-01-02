export class Task extends Base {
  declare isStatusLow: () => boolean;
  declare statusLowBang: () => Promise<true | undefined>;
  declare static statusLow: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static notStatusLow: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare isStatusHigh: () => boolean;
  declare statusHighBang: () => Promise<true | undefined>;
  declare static statusHigh: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static notStatusHigh: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isATask: void;

  static {
    this.attribute("status", "integer");
    this.enum("status", { low: 0, high: 1 }, { prefix: true });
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
  id: string | number | bigint | null | undefined;
  constructor: typeof Task;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    statusLow<__Relation extends { _take?: Task | { _retypes(): Task } | null; model: abstract new (...args: any[]) => Task | (import("@blazetrails/activerecord").Base & { _retypes(): Task }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    notStatusLow<__Relation extends { _take?: Task | { _retypes(): Task } | null; model: abstract new (...args: any[]) => Task | (import("@blazetrails/activerecord").Base & { _retypes(): Task }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    statusHigh<__Relation extends { _take?: Task | { _retypes(): Task } | null; model: abstract new (...args: any[]) => Task | (import("@blazetrails/activerecord").Base & { _retypes(): Task }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    notStatusHigh<__Relation extends { _take?: Task | { _retypes(): Task } | null; model: abstract new (...args: any[]) => Task | (import("@blazetrails/activerecord").Base & { _retypes(): Task }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
