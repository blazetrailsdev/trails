import { Base } from "@blazetrails/actionmailer";

export class ApplicationMailer extends Base {
  static {
    this.default({ from: "Devise gallery <gallery@example.com>" });
    this.layout("mailer");
  }
}
