import { ApplicationController } from "./application-controller.js";

export class AbstractBaseController extends ApplicationController {
  declare static abstractBang: () => void;
}
AbstractBaseController.abstractBang();
