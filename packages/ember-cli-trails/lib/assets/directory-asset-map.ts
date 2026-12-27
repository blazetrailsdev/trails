import "../constants.directory-asset-map.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

export class DirectoryAssetMap {
  private readonly directory: Pathname;

  constructor(directory: string | Pathname) {
    this.directory = new Pathname(directory);
  }

  async toH(): Promise<{ assets: Record<string, string>; prepend: string }> {
    return {
      assets: await this.filesWithData(),
      prepend: "assets/",
    };
  }

  /** @internal */
  private async filesWithData(): Promise<Record<string, string>> {
    return (await this.files()).reduce<Record<string, string>>((manifest, file) => {
      const name = file.relativePathFrom(this.directory).toString();

      manifest[name] = name;

      return manifest;
    }, {});
  }

  /** @internal */
  private async files(): Promise<Pathname[]> {
    const files: Pathname[] = [];
    for (const file of this.directory.glob("**/*", File.FNM_DOTMATCH)) {
      if (await file.isFile()) files.push(file);
    }
    return files;
  }
}
