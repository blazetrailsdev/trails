import { I18n } from "@blazetrails/activesupport";
import { ApplicationController } from "./application-controller.ts";

/** The language switcher. `config/initializers/session-locale.ts` reads what it saves. */
export class LocalesController extends ApplicationController {
  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {}

  /** Goes back to the page it was used on, unless a form was sent to get that page. */
  async update(): Promise<void> {
    const locale = String(this.params.get("locale"));
    if (I18n.availableLocales().includes(locale)) await this.session.set("locale", locale);

    if (this.params.get("back") === "true") {
      await this.redirectBackOrTo(this.localePath(), { allowOtherHost: false });
    } else {
      await this.redirectTo(this.localePath());
    }
  }
}
