import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { User } from "../models/user.js";

export class ApplicationController extends ActionController.Base {
  private _currentUser: User | null = null;

  static {
    constSet(TopLevel, "ApplicationController", this);
    this.protectFromForgery();

    this.beforeAction(":modifyCurrentUser");
    this.beforeAction(":setPaperTrailWhodunnit");
  }

  rescueAction(e: unknown): never {
    throw e;
  }

  currentUser(): unknown {
    return this._currentUser;
  }

  infoForPaperTrail(): Record<string, unknown> {
    return { ip: this.request.remoteIp, user_agent: this.request.userAgent };
  }

  protected async modifyCurrentUser(): Promise<void> {
    await User.loadSchema();
    this._currentUser = new User({ id: 153 });
  }
}
