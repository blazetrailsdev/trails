import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Mailer as DeviseMailer } from "@blazetrails/devise/app/mailers/devise/mailer";

const Users = ((TopLevel as Record<string, unknown>).Users ??= constSet(TopLevel, "Users", {
  name: "Users",
}));

export class FromProcMailer extends DeviseMailer {
  static {
    constSet(Users, "FromProcMailer", this);
    this.default({ from: () => "custom@example.com" });
  }
}
