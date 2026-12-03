import { ActiveRecordError } from "../../../../../../../activerecord/lib/errors.js";
import { Widget } from "../models/widget.js";
import { ApplicationController } from "./application-controller.js";

export class GadgetsController extends ApplicationController {
  static {
    this.rescueFrom(ActiveRecordError, function (this: GadgetsController) {
      this.head(":gone");
    });
  }

  declare head: (status: string | number) => void;

  async show(): Promise<void> {
    this.render({ json: await Widget.find(1) });
  }
}
