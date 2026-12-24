import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod, rbFSend } from "@blazetrails/ruby-compat/object";
import { Authorization, Helper } from "../../../lib/pundit.js";

interface View
  extends Included<typeof Helper>, Pick<Included<typeof Authorization>, "policy" | "punditUser"> {}

class View {
  readonly controller: Controller;

  constructor(controller: Controller) {
    this.controller = controller;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Controller extends Included<typeof Authorization> {}

export class Controller {
  static View = View;

  static helper(mod: object): void {
    include(View, mod);
  }

  static helperMethod(method: string): void {
    rbModDefineMethod(View, method, function (this: View, ...args: unknown[]) {
      return rbFSend(this.controller, method, ...args);
    });
  }

  static {
    include(this, Authorization);
  }

  private _currentUser: unknown;
  readonly actionName: string;
  readonly params: unknown;

  constructor(currentUser: unknown, actionName: string, params: unknown) {
    this._currentUser = currentUser;
    this.actionName = actionName;
    this.params = params;
  }

  currentUser(): unknown {
    return this._currentUser;
  }

  setCurrentUser(currentUser: unknown): void {
    this._currentUser = currentUser;
  }
}
