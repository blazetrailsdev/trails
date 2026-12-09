import { ActionController, Mime } from "@blazetrails/actionpack";
import { I18n } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationController extends ActionController.Base {
  static {
    this.protectFromForgery();
    this.aroundAction(":setLocale");
    this.beforeAction(":currentUser", { unless: ":isDeviseController" });
    this.beforeAction(":authenticateUserBang", { if: ":isDeviseController" });
    this.respondTo(...Mime.SET.symbols);

    (
      this as unknown as { deviseGroup(name: string, opts: { contains: string[] }): void }
    ).deviseGroup("commenter", { contains: ["user", "admin"] });

    Object.defineProperty(this.prototype, "defaultUrlOptions", {
      get(this: ApplicationController): Record<string, unknown> {
        const locale = this.params.get("locale");
        return locale == null ? {} : { locale };
      },
      configurable: true,
    });
  }

  private setLocale(block: () => unknown): unknown {
    return I18n.withLocale((this.params.get("locale") as string) ?? I18n.defaultLocale(), () =>
      block(),
    );
  }
}

constSet(TopLevel, "ApplicationController", ApplicationController);
