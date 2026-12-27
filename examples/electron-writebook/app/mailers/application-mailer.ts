import { Base } from "@blazetrails/actionmailer";

export class ApplicationMailer extends Base {
  static {
    this.default({ from: "from@example.com" });
    this.layout("mailer");
  }
}
