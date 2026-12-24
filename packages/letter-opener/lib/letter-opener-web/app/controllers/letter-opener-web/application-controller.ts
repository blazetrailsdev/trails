import { LetterOpenerWeb } from "../../../letter-opener-web.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { ActionController } from "@blazetrails/actionpack";
import { Trails } from "@blazetrails/trailties";

export class ApplicationController extends ActionController.Base {
  static {
    constSet(LetterOpenerWeb, "ApplicationController", this);

    this.protectFromForgery({
      with: "exception",
      unless: () => Trails.configuration?.apiOnly,
    });
  }
}
