import type { ActionMailer } from "@blazetrails/actionmailer";
import { constantize } from "@blazetrails/activesupport";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import { Helpers } from "../../../mailers/helpers.js";
import { Devise } from "../../../namespaces.js";

type Options = Record<string, unknown>;

const ParentMailer = constantize(Devise.parentMailer) as typeof ActionMailer.Base;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Devise::Mailers::Helpers` (`app/mailers/devise/mailer.rb:5`); the class/interface merge is how a mixin surfaces on the type side.
export interface Mailer extends Helpers {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above.
export class Mailer extends ParentMailer {
  static {
    include(this, Helpers);
  }

  confirmationInstructions(record: object, token: unknown, opts: Options = {}): Promise<unknown> {
    rbObjIvarSet(this, "@token", token);
    return this.deviseMail(record, "confirmationInstructions", opts);
  }

  resetPasswordInstructions(record: object, token: unknown, opts: Options = {}): Promise<unknown> {
    rbObjIvarSet(this, "@token", token);
    return this.deviseMail(record, "resetPasswordInstructions", opts);
  }

  unlockInstructions(record: object, token: unknown, opts: Options = {}): Promise<unknown> {
    rbObjIvarSet(this, "@token", token);
    return this.deviseMail(record, "unlockInstructions", opts);
  }

  emailChanged(record: object, opts: Options = {}): Promise<unknown> {
    return this.deviseMail(record, "emailChanged", opts);
  }

  passwordChange(record: object, opts: Options = {}): Promise<unknown> {
    return this.deviseMail(record, "passwordChange", opts);
  }
}

constSet(Devise, "Mailer", Mailer);
