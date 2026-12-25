import { ApplicationController } from "./application-controller.ts";

export class ClassicAccountController extends ApplicationController {
  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {}
}
