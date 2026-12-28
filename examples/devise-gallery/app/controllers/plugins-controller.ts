import { ApplicationController } from "./application-controller.ts";
import { Plugin } from "../models/plugin.ts";

export class PluginsController extends ApplicationController {
  declare ready: Plugin[];
  declare needProvider: Plugin[];
  declare toCome: Plugin[];

  async index(): Promise<void> {
    this.ready = Plugin.all().filter((plugin) => plugin.isReady() && plugin.setup == null);
    this.needProvider = Plugin.all().filter((plugin) => plugin.setup != null);
    this.toCome = Plugin.all().filter((plugin) => !plugin.isReady());
  }
}
