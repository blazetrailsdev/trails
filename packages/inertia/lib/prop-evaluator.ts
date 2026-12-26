import { rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { BaseProp, type Controller } from "./base-prop.js";

export class PropEvaluator {
  /** @internal */
  private _controller: Controller;

  constructor(controller: Controller) {
    this._controller = controller;
  }

  call(prop: unknown): unknown {
    if (prop instanceof BaseProp) {
      return prop.call(this._controller);
    } else if (rbObjIsProc(prop)) {
      return prop.call(this._controller, this._controller);
    } else {
      return prop;
    }
  }
}
