import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export interface PathOptions {
  with?: string | string[];
  glob?: string | (() => string);
  loadPath?: boolean;
  eagerLoad?: boolean;
  autoload?: boolean;
  autoloadOnce?: boolean;
  exclude?: string[] | (() => string[]);
}

export class Root {
  path: Pathname | null;
  /** @internal */
  _root: Map<string, Path> = new Map();

  constructor(path: Pathname | null) {
    this.path = path;
  }

  set(path: string, value: string | string[]): Path {
    const glob = this.get(path) ? this.get(path)!.glob : undefined;
    return this.add(path, { with: value, glob });
  }

  add(path: string, options: PathOptions = {}): Path {
    const with_ =
      options.with === undefined
        ? [path]
        : Array.isArray(options.with)
          ? options.with
          : [options.with];
    const node = new Path(this, path, with_, options);
    this._root.set(path, node);
    return node;
  }

  get(path: string): Path | undefined {
    return this._root.get(path);
  }

  values(): Path[] {
    return [...this._root.values()];
  }

  keys(): string[] {
    return [...this._root.keys()];
  }

  valuesAt(...list: string[]): Array<Path | undefined> {
    return list.map((key) => this._root.get(key));
  }

  allPaths(): Path[] {
    return Array.from(new Set(this.values()));
  }

  autoloadOnce(): string[] {
    return this.filterBy((path) => path.isAutoloadOnce());
  }

  eagerLoad(): string[] {
    return this.filterBy((path) => path.isEagerLoad());
  }

  autoloadPaths(): string[] {
    return this.filterBy((path) => path.isAutoload());
  }

  loadPaths(): string[] {
    return this.filterBy((path) => path.isLoadPath());
  }

  private filterBy(block: (path: Path) => boolean): string[] {
    const out: string[] = [];
    for (const path of this.allPaths()) {
      if (!block(path)) continue;
      const paths = path.existentDirectories();
      const excluded = new Set<string>();
      for (const p of path.children()) {
        if (block(p)) continue;
        for (const d of p.existentDirectories()) excluded.add(d);
      }
      for (const d of paths) if (!excluded.has(d)) out.push(d);
    }
    return Array.from(new Set(out));
  }
}

export class Path {
  private _glob: string | (() => string) | undefined;
  private _paths: string[];
  private _current: string;
  private _root: Root;
  private _autoloadOnce = false;
  private _eagerLoad = false;
  private _autoload = false;
  private _loadPath = false;
  private _exclude: PathOptions["exclude"];

  constructor(root: Root, current: string, paths: string[], options: PathOptions = {}) {
    this._root = root;
    this._current = current;
    this._paths = [...paths];
    this._glob = options.glob;
    this._exclude = options.exclude;
    if (options.autoloadOnce) this.autoloadOnceBang();
    else this.skipAutoloadOnceBang();
    if (options.eagerLoad) this.eagerLoadBang();
    else this.skipEagerLoadBang();
    if (options.autoload) this.autoloadBang();
    else this.skipAutoloadBang();
    if (options.loadPath) this.loadPathBang();
    else this.skipLoadPathBang();
  }

  get glob(): string | undefined {
    return typeof this._glob === "function" ? this._glob() : this._glob;
  }

  set glob(glob: string | undefined) {
    this._glob = glob;
  }

  absoluteCurrent(): string {
    return File.expandPath(this._current, this._root.path);
  }

  children(): Path[] {
    const keys = this._root
      .keys()
      .filter((k) => k.startsWith(this._current) && k !== this._current);
    return this._root.valuesAt(...keys.sort()) as Path[];
  }

  first(): string | undefined {
    return this.expanded()[0];
  }

  last(): string | undefined {
    return this.expanded().at(-1);
  }

  autoloadOnceBang(): void {
    this._autoloadOnce = true;
  }
  skipAutoloadOnceBang(): void {
    this._autoloadOnce = false;
  }
  isAutoloadOnce(): boolean {
    return this._autoloadOnce;
  }

  eagerLoadBang(): void {
    this._eagerLoad = true;
  }
  skipEagerLoadBang(): void {
    this._eagerLoad = false;
  }
  isEagerLoad(): boolean {
    return this._eagerLoad;
  }

  autoloadBang(): void {
    this._autoload = true;
  }
  skipAutoloadBang(): void {
    this._autoload = false;
  }
  isAutoload(): boolean {
    return this._autoload;
  }

  loadPathBang(): void {
    this._loadPath = true;
  }
  skipLoadPathBang(): void {
    this._loadPath = false;
  }
  isLoadPath(): boolean {
    return this._loadPath;
  }

  each(block: (path: string) => void): void {
    this._paths.forEach((path) => block(path));
  }

  push(path: string): void {
    this._paths.push(path);
  }

  concat(paths: string[]): string[] {
    this._paths.push(...paths);
    return this._paths;
  }

  unshift(...paths: string[]): string[] {
    this._paths.unshift(...paths);
    return this._paths;
  }

  toAry(): string[] {
    return this._paths;
  }
  toA(): string[] {
    return this.expanded();
  }

  paths(): Pathname[] {
    if (this._root.path === null) throw new RuntimeError("You need to set a path root");

    return this._paths.map((p) => new Pathname(this._root.path!).join(p));
  }

  extensions(): string[] | undefined {
    return this.glob?.match(/\{([\S]+)\}/)?.[1].split(",");
  }

  /** @inventedArm resolveTsThenJs — PERMANENT */
  expanded(): string[] {
    if (this._root.path === null) throw new RuntimeError("You need to set a path root");
    const result: string[] = [];
    for (let path of this._paths) {
      path = File.expandPath(path, this._root.path);
      if (this.glob && File.isDirectory(path)) {
        result.push(...this.filesIn(path));
      } else {
        result.push(resolveTsThenJs(path));
      }
    }
    return Array.from(new Set(result));
  }

  existent(): string[] {
    return this.expanded().filter((f) => {
      const doesExist = File.isExist(f);

      if (!doesExist && File.isSymlink(f)) {
        throw new RuntimeError(
          `File ${rbInspect(f)} is a symlink that does not point to a valid file`,
        );
      }
      return doesExist;
    });
  }

  existentDirectories(): string[] {
    return this.expanded().filter((d) => File.isDirectory(d));
  }

  /**
   * @internal
   * @inventedArm filter — PERMANENT
   */
  private filesIn(path: string): string[] {
    let files = Dir.glob(this.glob!, { base: path }).filter((file) => !file.endsWith(".d.ts"));
    const exclude = typeof this._exclude === "function" ? this._exclude() : this._exclude;
    if (exclude) files = files.filter((f) => !exclude.includes(f));
    return files.map((file) => File.join(path, file)).sort();
  }
}
