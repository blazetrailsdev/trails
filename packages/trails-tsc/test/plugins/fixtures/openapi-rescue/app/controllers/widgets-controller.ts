import { Widget } from "../models/widget.js";
import { ApplicationController } from "./application-controller.js";

export class WidgetsController extends ApplicationController {
  declare static beforeAction: (...args: unknown[]) => void;
  declare static skipBeforeAction: (...args: unknown[]) => void;
  declare widget: Widget;

  static {
    this.beforeAction("setWidget", { only: ["update", "destroy"] });
    this.skipBeforeAction("setWidget", { only: ["destroy"] });
  }

  async show(): Promise<void> {
    this.render({ json: await Widget.find(1) });
  }

  async create(): Promise<void> {
    this.render({ json: await Widget.create({ name: "x" }), status: 201 });
  }

  async scoped(): Promise<void> {
    this.render({ json: await Widget.all().find(1) });
  }

  async owned(): Promise<void> {
    const widget = new Widget();
    this.render({ json: await widget.parts.find(1) });
  }

  async narrowed(): Promise<void> {
    const widget = new Widget();
    this.render({ json: await widget.parts.where({ name: "x" }).find(1) });
  }

  async searched(): Promise<void> {
    this.render({ json: await Widget.all().find((w: Widget) => w.name === "x") });
  }

  listed(): void {
    this.render({ json: [1, 2].find((n) => n === 1) ?? 0 });
  }

  update(): void {
    this.render({ json: this.widget });
  }

  destroy(): void {}

  private async setWidget(): Promise<void> {
    this.widget = await Widget.find(1);
  }
}
