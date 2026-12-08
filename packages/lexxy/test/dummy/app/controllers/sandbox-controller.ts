import { presenceIn } from "@blazetrails/activesupport";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { ApplicationController } from "./application-controller.js";

export class SandboxController extends ApplicationController {
  static readonly ALLOWED_TEMPLATES = [
    "default",
    "tables",
    "code",
    "lists",
    "highlights",
    "images",
    "empty",
  ];

  declare template: string;

  show(): void {
    this.template =
      presenceIn(this.params.get("template"), SandboxController.ALLOWED_TEMPLATES) != null
        ? (this.params.get("template") as string)
        : "default";
  }
}
constSet(TopLevel, "SandboxController", SandboxController);
