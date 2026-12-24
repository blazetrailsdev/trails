import "@blazetrails/trailties/trailties/action-controller";
import "./omniauth-twitter.js";
import { ActionController, type Mapper } from "@blazetrails/actionpack";
import { Errors, ModelName } from "@blazetrails/activemodel";
import { Logger, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/devise-i18n";
import { ViewHelpers } from "../../lib/view-helpers.js";

const PACKAGE_ROOT = File.expandPath("../..", import.meta.dirname);

export class User {
  readonly email = "me@example.com";
  readonly rememberMe = null;
  readonly reset_password_token = null;

  isPendingReconfirmation(): boolean {
    return false;
  }

  static isUnlockStrategyEnabled(_something: string): boolean {
    return true;
  }

  static get omniauthProviders(): string[] {
    return ["twitter"];
  }

  static get modelName(): ModelName {
    return new ModelName(this);
  }

  get modelName(): ModelName {
    return User.modelName;
  }

  get errors(): Errors<User> {
    const errors = new Errors<User>(this);
    errors.add("base", ":invalid");
    return errors;
  }

  static humanAttributeName(attribute: string, _options: object = {}): string {
    return attribute;
  }

  static lookupAncestors(): (typeof User)[] {
    return [this];
  }

  static readonly i18nScope = "activemodel";
}
export const USER = new User();

export class DeviseMapping {
  isConfirmable(): boolean {
    return true;
  }

  isLockable(): boolean {
    return true;
  }

  isOmniauthable(): boolean {
    return true;
  }

  isRecoverable(): boolean {
    return true;
  }

  isRegisterable(): boolean {
    return true;
  }

  isRememberable(): boolean {
    return true;
  }
}

export class DeviseI18nViewsApp extends Application {
  static viewPath: string;
  static viewToRender: string;

  static useDeviseI18nViewsBang(): void {
    this.viewPath = File.join(PACKAGE_ROOT, "app/views");
  }

  static useDeviseViewsBang(): void {
    this.viewPath = File.expandPath("../devise/app/views", PACKAGE_ROOT);
  }

  static {
    Application.register(this, import.meta.dirname);

    this.instance().config.secretKeyBase = "secret_key_base";

    Trails.logger = this.instance().config.logger = new Logger(null);

    this.instance().config.eagerLoad = false;

    this.instance().config.logLevel = "warn";
  }
}

export async function initializeViewsAppBang(): Promise<void> {
  if (!DeviseI18nViewsApp.instance().isInitialized()) {
    await DeviseI18nViewsApp.instance().initializeBang();

    DeviseI18nViewsApp.instance()
      .routes()
      .draw(function (this: Mapper) {
        this.get("index", { to: "test#index" });
      });
  }
}

const URL_HELPERS = [
  "confirmationPath",
  "confirmationUrl",
  "editPasswordUrl",
  "newConfirmationPath",
  "newPasswordPath",
  "newRegistrationPath",
  "newSessionPath",
  "newUnlockPath",
  "omniauthAuthorizePath",
  "passwordPath",
  "registrationPath",
  "sessionPath",
  "unlockPath",
  "unlockUrl",
];

const TestHelper = {
  resource: () => USER,

  resourceName: () => "User",

  resourceClass: () => User,

  deviseErrorMessagesBang: () => null,

  deviseMapping: () => new DeviseMapping(),

  ...Object.fromEntries(
    URL_HELPERS.map((m) => [m, (...args: unknown[]) => `${underscore(m)}${rbInspect(args)}`]),
  ),
};

export class TestController extends ActionController.Base {
  static {
    constSet(TopLevel, "TestController", this);
    this.allowForgeryProtection = false;
    this.helper(TestHelper);
    this.helper(ViewHelpers);

    this.beforeAction(function (this: TestController) {
      this.prependViewPath(DeviseI18nViewsApp.viewPath);
    });
  }

  declare resource: User;

  async index(): Promise<void> {
    if (!/\/(new|edit)$/.test(DeviseI18nViewsApp.viewToRender)) this.resource = USER;
    await this.render(DeviseI18nViewsApp.viewToRender);
  }
}

export class TestApiController extends ActionController.API {}
