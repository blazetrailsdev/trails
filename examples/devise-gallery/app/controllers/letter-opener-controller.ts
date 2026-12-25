import { ApplicationController } from "./application-controller.ts";

export class LetterOpenerController extends ApplicationController {
  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {}
}
