import "./constants.zeitwerk-checker.generated.js";
import { Dependencies } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Loader } from "@blazetrails/zeitwerk";

export class ZeitwerkChecker {
  static async check(): Promise<(string | Pathname)[]> {
    await Loader.eagerLoadAll();

    const autoloaded = [...Dependencies.autoloadPaths, ...Dependencies.autoloadOncePaths];
    const eagerLoaded = [...Dependencies._eagerLoadPaths];

    let unchecked = autoloaded.filter((dir) => !eagerLoaded.includes(dir));
    const selected: (string | Pathname)[] = [];
    for (const dir of unchecked) {
      const path = dir.toString();
      if ((await File.isDirectoryAsync(path)) && (await Dir.childrenAsync(path)).length > 0) {
        selected.push(dir);
      }
    }
    unchecked = selected;
    return unchecked;
  }
}
