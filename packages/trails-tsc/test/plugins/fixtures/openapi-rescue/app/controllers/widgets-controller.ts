import { Widget } from "../models/widget.js";
import { ApplicationController } from "./application-controller.js";

export class WidgetsController extends ApplicationController {
  async show(): Promise<void> {
    this.render({ json: await Widget.find(1) });
  }

  async create(): Promise<void> {
    this.render({ json: await Widget.create({ name: "x" }), status: 201 });
  }
}
