import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationController extends ActionController.API {
  static {
    this.respondTo("json");
  }
}

constSet(TopLevel, "ApplicationController", ApplicationController);
