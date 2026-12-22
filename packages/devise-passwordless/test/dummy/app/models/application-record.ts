import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { MagicLinkAuthenticatable } from "@blazetrails/devise-passwordless/models/magic-link-authenticatable.js";

export interface ApplicationRecord extends Pick<
  MagicLinkAuthenticatable,
  "encodePasswordlessToken" | "isActiveForMagicLinkAuthentication" | "magicLinkInactiveMessage"
> {
  email: string;
  password: string | null;
  isActiveForAuthentication(): boolean;
  inactiveMessage(): string;
  skipConfirmationBang(): void;
  skipConfirmationNotificationBang(): void;
}

export class ApplicationRecord extends Base {
  declare static devise: (...modules: string[]) => void;

  static {
    constSet(TopLevel, "ApplicationRecord", this);
    this.primaryAbstractClass();
  }
}
