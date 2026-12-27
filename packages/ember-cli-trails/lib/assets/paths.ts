import "../constants.paths.generated.js";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { HTML5 } from "@blazetrails/nokogiri";
import type { App } from "../app.js";

export class Paths {
  /** @internal */
  protected readonly app: Pick<App, "distPath" | "rootPath">;

  constructor(app: Pick<App, "distPath" | "rootPath">) {
    this.app = app;
  }

  assets(): Pathname {
    return this.app.distPath().join("assets");
  }

  assetMap(): Pathname | null {
    return Pathname.glob(this.assets().join("assetMap*.json"))[0] ?? null;
  }

  packageJson(): Pathname {
    return this.app.rootPath().join("package.json");
  }

  indexHtml(): Pathname {
    return this.app.distPath().join("index.html");
  }

  async isVite(): Promise<boolean> {
    return (
      this.indexHtml().isExist() &&
      HTML5.parse(await this.indexHtml().read()).atCss('script[type="module"]') != null
    );
  }
}
