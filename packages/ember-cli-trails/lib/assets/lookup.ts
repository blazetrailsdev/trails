import "../constants.lookup.generated.js";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { App } from "../app.js";
import { AssetMap } from "./asset-map.js";
import { DirectoryAssetMap } from "./directory-asset-map.js";
import { Paths } from "./paths.js";

export class Lookup {
  private readonly paths: Paths;
  private _packageJson?: Record<string, unknown>;

  constructor(app: Pick<App, "distPath" | "rootPath">) {
    this.paths = new Paths(app);
  }

  async javascriptAssets(): Promise<string[]> {
    return (await this.assetMap()).javascripts();
  }

  async stylesheetAssets(): Promise<string[]> {
    return (await this.assetMap()).stylesheets();
  }

  /** @internal */
  private async assetMap(): Promise<AssetMap> {
    return new AssetMap({
      name: await this.nameFromPackageJson(),
      assetMap: await this.assetMapHash().toH(),
      indexHtml: this.paths.indexHtml(),
    });
  }

  /** @internal */
  protected assetMapFile(): Pathname | null {
    return this.paths.assetMap();
  }

  /** @internal */
  private assetMapHash(): DirectoryAssetMap {
    return new DirectoryAssetMap(this.paths.assets());
  }

  /** @internal */
  private async nameFromPackageJson(): Promise<string> {
    return fetch<string>(await this.packageJson(), "name");
  }

  /** @internal */
  private async packageJson(): Promise<Record<string, unknown>> {
    return (this._packageJson ??= JSON.parse(await this.paths.packageJson().read()) as Record<
      string,
      unknown
    >);
  }
}
