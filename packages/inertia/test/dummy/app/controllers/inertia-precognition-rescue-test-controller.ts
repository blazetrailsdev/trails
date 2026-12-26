import type { ActionController } from "@blazetrails/actionpack";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { InertiaPrecognitionTestController } from "./inertia-precognition-test-controller.js";

export class InertiaPrecognitionRescueTestController extends InertiaPrecognitionTestController {
  static {
    this.rescueFrom(StandardError, function (this: ActionController.Base) {
      return this.head(":internal_server_error");
    });
  }
}
