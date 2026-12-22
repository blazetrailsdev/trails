import { Mailer as DeviseMailer } from "@blazetrails/devise/app/mailers/devise/mailer.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import { Devise } from "../../../../namespaces.js";

type Options = Record<string, unknown>;

export class Mailer extends DeviseMailer {
  magicLink(
    record: object,
    token: unknown,
    rememberMe: unknown,
    opts: Options = {},
  ): Promise<unknown> {
    rbObjIvarSet(this, "@token", token);
    rbObjIvarSet(this, "@remember_me", rememberMe);
    rbObjIvarSet(this, "@opts", opts);
    return this.deviseMail(record, "magicLink", opts);
  }
}

constSet(Devise.Passwordless, "Mailer", Mailer);
