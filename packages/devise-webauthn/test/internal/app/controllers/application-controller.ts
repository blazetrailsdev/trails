import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationController extends ActionController.Base {
  static {
    this.respondTo("html", "json");
  }
}

constSet(TopLevel, "ApplicationController", ApplicationController);
