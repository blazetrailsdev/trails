import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "./application-controller.ts";

/** Pages that show code from `providers/`, which the app reads as text and never imports. */
export class ProviderSetupsController extends ApplicationController {
  declare sources: Record<string, string>;

  static {
    this.layout("plugin");
  }

  async oauth2(): Promise<void> {
    this.sources = await this.read("providers/github-strategy.ts", "providers/github.ts");
  }

  async openid(): Promise<void> {
    this.sources = await this.read("providers/openid.ts");
  }

  private async read(...paths: string[]): Promise<Record<string, string>> {
    const sources: Record<string, string> = {};
    for (const path of paths)
      sources[path] = await File.readAsync(Trails.root()!.join(path).toString());
    return sources;
  }
}
