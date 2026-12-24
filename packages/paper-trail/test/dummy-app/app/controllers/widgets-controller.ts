import type { Parameters } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Widget } from "../models/widget.js";
import { ApplicationController } from "./application-controller.js";

export class WidgetsController extends ApplicationController {
  static {
    constSet(TopLevel, "WidgetsController", this);
  }

  widget: Widget | null = null;

  paperTrailEnabledForController(): boolean {
    return this.request.userAgent !== "Disable User-Agent";
  }

  async create(): Promise<void> {
    this.widget = await Widget.create(this.widgetParams());
    await this.head(":ok");
  }

  async update(): Promise<void> {
    this.widget = (await Widget.find(this.params.get("id"))) as Widget;
    await this.widget.update(this.widgetParams());
    await this.head(":ok");
  }

  async destroy(): Promise<void> {
    this.widget = (await Widget.find(this.params.get("id"))) as Widget;
    await this.widget.destroy();
    await this.head(":ok");
  }

  protected widgetParams(): Record<string, unknown> {
    return (this.params.get("widget") as Parameters).permitBang() as never;
  }
}
