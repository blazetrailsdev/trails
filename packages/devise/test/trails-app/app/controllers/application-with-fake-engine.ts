import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class FakeEngine {
  userOnEngineConfirmationPath(): string {
    return "/user_on_engine/confirmation";
  }

  newUserOnEngineSessionPath(): string {
    return "/user_on_engine/confirmation/new";
  }

  newUserOnEngineRegistrationPath(): string {
    return "/user_on_engine/registration/new";
  }

  newUserOnEnginePasswordPath(): string {
    return "/user_on_engine/password/new";
  }

  newUserOnEngineUnlockPath(): string {
    return "/user_on_engine/unlock/new";
  }
}

export class ApplicationWithFakeEngine extends ApplicationController {
  static {
    this.helperMethod("fakeEngine");
  }

  private _fakeEngine?: FakeEngine;

  private get fakeEngine(): FakeEngine {
    return (this._fakeEngine ??= new FakeEngine());
  }
}

constSet(TopLevel, "ApplicationWithFakeEngine", ApplicationWithFakeEngine);
constSet(TopLevel, "FakeEngine", FakeEngine);
