import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "./application-controller.ts";

/** Pages that show code from `providers/`, which the app reads as text and never imports. */
export class ProviderSetupsController extends ApplicationController {
  declare path: string;
  declare source: string;

  static {
    this.layout("plugin");
  }

  async oauth2(): Promise<void> {
    await this.read("providers/github.ts");
  }

  async openid(): Promise<void> {
    await this.read("providers/openid.ts");
  }

  private async read(path: string): Promise<void> {
    this.path = path;
    this.source = await File.readAsync(Trails.root()!.join(path).toString());
  }
}
