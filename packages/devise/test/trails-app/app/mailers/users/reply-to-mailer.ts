import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Mailer as DeviseMailer } from "@blazetrails/devise/app/mailers/devise/mailer";

const Users = ((TopLevel as Record<string, unknown>).Users ??= constSet(TopLevel, "Users", {
  name: "Users",
}));

export class ReplyToMailer extends DeviseMailer {
  static {
    constSet(Users, "ReplyToMailer", this);
    this.default({ from: "custom@example.com" });
    this.default({ replyTo: "custom_reply_to@example.com" });
  }
}
