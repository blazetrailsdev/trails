import type { Request } from "@blazetrails/rack";
import type { Action } from "./action.js";

export class ActionCollection {
  /** @internal */
  private _actionClasses: (typeof Action)[];

  constructor() {
    this._actionClasses = [];
  }

  add(actionClass: typeof Action): (typeof Action)[] {
    this._actionClasses.push(actionClass);
    return this._actionClasses;
  }

  actionForRequest(request: Request): typeof Action | null {
    return (
      this._actionClasses.find((actionClass) => actionClass.isRouteMatch(request.pathInfo)) ?? null
    );
  }
}
