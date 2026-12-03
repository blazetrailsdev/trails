import { ApplicationController } from "./application-controller.js";

export class StaticAbstractController extends ApplicationController {
  declare static abstractBang: () => void;
  static {
    this.abstractBang();
  }
}
