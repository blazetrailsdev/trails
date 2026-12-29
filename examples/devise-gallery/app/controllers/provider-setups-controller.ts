import { ActionController } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { Plugin } from "../models/plugin.ts";
import { ApplicationController } from "./application-controller.ts";

/** Pages that show code from `providers/`, which the app reads as text and never imports. */
export class ProviderSetupsController extends ApplicationController {
  declare plugin: Plugin;
  declare files: { path: string; source: string }[];
  declare others: Plugin[];

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    const setups = Plugin.all().filter((plugin) => plugin.setup != null);
    const plugin = setups.find(({ setup }) => setup === this.params.get("id"));
    if (plugin == null) throw new ActionController.RoutingError("Not Found");

    this.plugin = plugin;
    this.others = setups.filter((other) => other !== plugin);
    this.files = await Promise.all(
      plugin.files.map(async (path) => ({
        path,
        source: await File.readAsync(Trails.root()!.join(path).toString()),
      })),
    );
  }
}
