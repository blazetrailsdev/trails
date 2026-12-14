import { sortByBang } from "@blazetrails/ruby-compat/array";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import type { Cref } from "../cref.js";
import { ConflictingNamespaceDefinitionError } from "../error.js";
import type { Loader } from "../loader.js";

type Entry = [basename: string, abspath: string, ftype: string];

export class FileSystem {
  private _loader: Loader;

  constructor(loader: Loader) {
    this._loader = loader;
  }

  async ls(
    dir: string,
    { collapse = true }: { collapse?: boolean } = {},
    block: (basename: string, abspath: string, ftype: string) => unknown,
  ): Promise<void> {
    const children: Entry[] = [];
    for await (const entry of this.relevantDirEntries(dir)) children.push(entry);

    sortByBang(children, ([basename]) => basename);

    for (const [basename, abspath, ftype] of children) {
      if (ftype === "directory") {
        if (!(await this.hasAtLeastOneRubyFile(abspath))) {
          this._loader.__log(() => `directory ${abspath} is ignored because it has no Ruby files`);
          continue;
        } else if (collapse && this._loader.__isCollapse(abspath)) {
          await this.ls(abspath, { collapse }, block);
          continue;
        }
      }

      await block(basename, abspath, ftype);
    }
  }

  walkUp(abspath: string, block: (abspath: string) => unknown): void {
    for (;;) {
      block(abspath);
      const [dirname, basename] = File.split(abspath);
      abspath = dirname;
      if (basename === "/") break;
    }
  }

  async hasExactlyOneNsfile(cref: Cref, dir: string): Promise<string | null> {
    if (this._loader.nsfile == null) return null;

    if (!this._loader.__isCollapseParent(dir)) {
      const nsfileAbspath = File.join(dir, this._loader.nsfile);
      if (
        (await File.isExistAsync(nsfileAbspath)) &&
        !this._loader.__isIgnoredPath(nsfileAbspath)
      ) {
        return nsfileAbspath;
      }
      return null;
    }

    let nsfile: string | null = null;

    const toVisit = [dir];
    let next: string | undefined;
    while ((next = toVisit.shift()) !== undefined) {
      dir = next;
      for await (const [basename, abspath, ftype] of this.relevantDirEntries(dir)) {
        if (ftype === "file" && basename === this._loader.nsfile) {
          if (nsfile != null) {
            throw new ConflictingNamespaceDefinitionError(cref.path(), {
              location: nsfile,
              conflictingFile: abspath,
            });
          }
          nsfile = abspath;
        } else if (ftype === "directory" && this._loader.__isCollapse(abspath)) {
          toVisit.push(abspath);
        }
      }
    }

    return nsfile;
  }

  async isSupportedFtype(abspath: string): Promise<string | null> {
    if (this.isJsExtension(abspath)) {
      return "file";
    } else if (await this.isDir(abspath)) {
      return "directory";
    }
    return null;
  }

  isJsExtension(path: string): boolean {
    return /\.[jt]s$/.test(path) && !/\.d\.ts$|\.test\.[jt]s$/.test(path);
  }

  isDir(path: string): Promise<boolean> {
    const { _manifestChildren } = this._loader;
    if (_manifestChildren != null) {
      return Promise.resolve(_manifestChildren[path] instanceof Set);
    }
    return File.isDirectoryAsync(path);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _isExist(path: string): Promise<boolean> {
    const { _manifestChildren } = this._loader;
    if (_manifestChildren != null) return Promise.resolve(Object.hasOwn(_manifestChildren, path));
    return File.isExistAsync(path);
  }

  isHidden(basename: string): boolean {
    return basename.startsWith(".");
  }

  /** @internal */
  private async hasAtLeastOneRubyFile(dir: string): Promise<boolean> {
    const toVisit = [dir];

    let next: string | undefined;
    while ((next = toVisit.shift()) !== undefined) {
      dir = next;
      for await (const [, abspath, ftype] of this.relevantDirEntries(dir)) {
        if (ftype === "file") return true;
        toVisit.push(abspath);
      }
    }

    return false;
  }

  /** @internal */
  private async *relevantDirEntries(dir: string): AsyncGenerator<Entry> {
    for await (const [basename, abspath, ftype] of this.eachRubyFileOrDirectory(dir)) {
      if (this._loader.__isIgnoredPath(abspath)) continue;

      if (ftype === "file") {
        yield [basename, abspath, ftype];
      } else {
        if (!this._loader.__isRootDir(abspath)) yield [basename, abspath, ftype];
      }
    }
  }

  /** @internal */
  private async *eachRubyFileOrDirectory(dir: string): AsyncGenerator<Entry> {
    const children = new Set(
      this._loader._manifestChildren?.[dir] ?? (await Dir.childrenAsync(dir)),
    );
    for (const basename of children) {
      if (this.isHidden(basename)) continue;

      if (this.isJsExtension(basename)) {
        if (basename.endsWith(".js") && children.has(basename.replace(/\.js$/, ".ts"))) continue;
        const abspath = File.join(dir, basename);
        yield [basename, abspath, "file"];
      } else {
        const abspath = File.join(dir, basename);
        if (await this.isDir(abspath)) yield [basename, abspath, "directory"];
      }
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FileSystem, null, "Zeitwerk::Loader::FileSystem"]]);
