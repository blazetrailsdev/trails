import { ApplicationController } from "../application-controller.js";

export class PagesController extends ApplicationController {
  async show(): Promise<void> {
    await this.render({ template: `pages/${String(this.params.get("id"))}`, layout: false });
  }
}
