import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "../application-controller.js";

const Publisher = ((TopLevel as Record<string, unknown>).Publisher ??= constSet(
  TopLevel,
  "Publisher",
  { name: "Publisher" },
));

export class RegistrationsController extends ApplicationController {
  static {
    constSet(Publisher, "RegistrationsController", this);
  }
}
