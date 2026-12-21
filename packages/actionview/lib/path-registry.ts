import { File } from "@blazetrails/ruby-compat/file";
import { PathSet } from "./path-set.js";
import { ActionView } from "./namespaces.js";
import { FileSystemResolver } from "./template/resolver.js";
import type { PathSetResolver } from "./path-set.js";

type ClassLike = new (...args: unknown[]) => unknown;

export class PathRegistry {
  /** @internal */
  static readonly fileSystemResolverHooks: Array<() => void> = [];

  private static _fileSystemResolvers = new Map<string, FileSystemResolver>();
  private static _viewPathsByClass = new Map<ClassLike, PathSet>();

  /** @internal */
  static getViewPaths(klass: ClassLike): PathSet | undefined {
    if (this._viewPathsByClass.has(klass)) return this._viewPathsByClass.get(klass);
    const superclass = Object.getPrototypeOf(klass) as ClassLike | null;
    return superclass && typeof superclass === "function" && superclass !== Function.prototype
      ? this.getViewPaths(superclass)
      : undefined;
  }

  /** @internal */
  static setViewPaths(klass: ClassLike, paths: PathSet): void {
    this._viewPathsByClass.set(klass, paths);
  }

  /** @internal */
  static castFileSystemResolvers(paths: Array<string | PathSetResolver>): PathSetResolver[] {
    let builtResolver = false;
    const result = paths.map((path) => {
      if (typeof path === "string") {
        path = File.expandPath(path);
        if (!this._fileSystemResolvers.has(path)) {
          builtResolver = true;
          this._fileSystemResolvers.set(path, new FileSystemResolver(path));
        }
        return this._fileSystemResolvers.get(path)!;
      }
      return path;
    });
    if (builtResolver) {
      for (const hook of this.fileSystemResolverHooks) hook();
    }
    return result;
  }

  /** @internal */
  static allFileSystemResolvers(): FileSystemResolver[] {
    return Array.from(this._fileSystemResolvers.values());
  }

  static allResolvers(): PathSetResolver[] {
    const seen = new Set<PathSetResolver>();
    const out: PathSetResolver[] = [];
    const add = (r: PathSetResolver) => {
      if (!seen.has(r)) {
        seen.add(r);
        out.push(r);
      }
    };
    for (const r of this._fileSystemResolvers.values()) add(r);
    for (const paths of this._viewPathsByClass.values()) {
      for (const r of paths.toAry()) add(r);
    }
    return out;
  }

  /** @internal */
  static reset(): void {
    this._fileSystemResolvers.clear();
    this._viewPathsByClass.clear();
    this.fileSystemResolverHooks.length = 0;
  }
}
ActionView.PathRegistry = PathRegistry;
