import { Base } from "@blazetrails/actionmailer";
export class ApplicationMailer extends Base {
  static {
    this.default({ from: "posts@example.com" });
  }
}
