import { ArgumentError } from "./argument-error.js";
import { Dir } from "./dir.js";
import { Errno } from "./errno.js";
import { File } from "./file.js";
import { FileUtils } from "./file-utils.js";
import { getFs } from "./fs-adapter.js";
import { rbBlockGivenP } from "./hash.js";
import { IO } from "./io.js";
import { rbInspect, rbObjClass, rbObjClassname } from "./object.js";
import { rbHash } from "./rb-hash.js";
import { stringValue } from "./string/support.js";

const SEPARATOR_PAT = /\//;
const ABSOLUTE_PATH = /^\//;

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1511` `rb_cPathname` */
class Pathname {
  private readonly _path: string;

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:97` `path_initialize`, whose `RB_TYPE_P(arg, T_STRING)` arm and `StringValue` (`:100-107`) take a binary String too */
  constructor(arg: PathnameArg) {
    const str = stringValue(
      typeof arg === "string" || arg instanceof Uint8Array ? arg : arg.toPath(),
    );
    if (str.includes("\0")) throw new ArgumentError("pathname contains null byte");
    this._path = str;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:139` `path_eq` */
  equals(other: unknown): boolean {
    if (!(other instanceof Pathname)) return false;
    return this._path === other._path;
  }

  /** `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1516` `eql?`, which is `path_eq`.
   * @noRailsEquivalent PERMANENT */
  eql(other: unknown): boolean {
    return this.equals(other);
  }

  /** `vendor/ruby/v3.3.11/ext/pathname/pathname.c:200` `path_hash`.
   * @noRailsEquivalent PERMANENT */
  hash(): number {
    return rbHash(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:215` `path_to_s`, aliased `to_path` */
  toString(): string {
    return this._path;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:215` `path_to_s` */
  toPath(): string {
    return this._path;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:259` `path_sub_ext`, which keeps an extension of one character, a bare `.` (`:274-276`) */
  subExt(repl: string): Pathname {
    const ext = File.extname(this._path);
    const str2 = this._path.slice(0, this._path.length - (ext.length <= 1 ? 0 : ext.length));
    return new (this.constructor as typeof Pathname)(str2 + repl);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:873` `path_exist_p` */
  isExist(): boolean {
    return File.isExist(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:647` `path_open` */
  open(): File;
  open(...args: unknown[]): unknown;
  open(...args: unknown[]): unknown {
    const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as (file: File) => unknown) : undefined;
    const file = File as unknown as { open(fileName: string, ...rest: unknown[]): unknown };
    if (block) {
      return file.open(this.toPath(), args[0], ...args.slice(1), block);
    } else {
      return file.open(this.toPath(), ...args);
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:803` `path_expand_path` */
  expandPath(dname?: string | Pathname): Pathname {
    const str =
      dname === undefined
        ? File.expandPath(this._path)
        : File.expandPath(this._path, dname.toString());
    return new (this.constructor as typeof Pathname)(str);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:295` `path_realpath` */
  realpath(basedir: string | Pathname | null = null): Pathname {
    return new (this.constructor as typeof Pathname)(
      File.realpath(this._path, basedir == null ? null : basedir.toString()),
    );
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:222` `path_inspect` */
  inspect(): string {
    return `#<${rbObjClassname(this)}:${this._path}>`;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:791` `path_extname` */
  extname(): string {
    return File.extname(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:778` `path_dirname` */
  dirname(): Pathname {
    return new Pathname(File.dirname(this._path));
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:590` `mkpath` */
  async mkpath({ mode }: { mode?: number } = {}): Promise<null> {
    await FileUtils.mkpathAsync(this._path, { mode });
    return null;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:356` `path_read` */
  async read(): Promise<string> {
    return File.readAsync(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:397` `path_write` */
  async write(
    string: string | Uint8Array,
    options: { perm?: number; mode?: string } = {},
  ): Promise<number> {
    return File.writeAsync(this._path, string, options);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1288` `path_unlink` */
  async delete(): Promise<number> {
    try {
      await getFs().rmdir!(this._path);
      return 0;
    } catch (e) {
      if (!(e instanceof Errno.ENOTDIR)) throw e;
      return File.deleteAsync(this._path);
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1055` `path_empty_p` */
  isEmpty(): boolean {
    if (File.isDirectory(this._path)) {
      return Dir.isEmpty(this._path);
    } else {
      return File.isEmpty(this._path);
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:900` `path_file_p` */
  async isFile(): Promise<boolean> {
    return File.isFileAsync(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:161` `path_cmp` */
  compareTo(other: unknown): number | null {
    if (!(other instanceof Pathname)) return null;
    const s1 = this._path;
    const s2 = other._path;
    let p1 = 0;
    let p2 = 0;
    while (p1 < s1.length && p2 < s2.length) {
      let c1 = s1.charCodeAt(p1++);
      let c2 = s2.charCodeAt(p2++);
      if (c1 === 0x2f) c1 = 0;
      if (c2 === 0x2f) c2 = 0;
      if (c1 !== c2) {
        if (c1 < c2) return -1;
        else return 1;
      }
    }
    if (p1 < s1.length) return 1;
    if (p2 < s2.length) return -1;
    return 0;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:891` `path_directory_p` */
  async isDirectory(): Promise<boolean> {
    return File.isDirectoryAsync(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:449` `children` */
  async children(withDirectory = true): Promise<Pathname[]> {
    if (this._path === ".") withDirectory = false;
    const result: Pathname[] = [];
    for (const e of await Dir.childrenAsync(this._path)) {
      if (withDirectory) {
        result.push(new (this.constructor as typeof Pathname)(File.join(this._path, e)));
      } else {
        result.push(new (this.constructor as typeof Pathname)(e));
      }
    }
    return result;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/pathname/pathname.c:855` `path_executable_p`
   *
   * @noRailsEquivalent PERMANENT
   */
  isExecutable(): boolean {
    return File.isExecutable(this._path);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1080` `path_s_glob`
   *
   * @noRailsEquivalent PERMANENT
   */
  static glob(pattern: string | Pathname, flags = 0): Pathname[] {
    return Dir.glob(pattern.toString(), flags).map((elt) => new this(elt));
  }

  /**
   * `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1120` `path_glob`
   *
   * @noRailsEquivalent PERMANENT
   */
  glob(pattern: string, flags = 0): Pathname[] {
    return Dir.glob(pattern, flags, { base: this._path }).map((elt) => this.join(elt));
  }

  /**
   * `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:598` `rmtree`
   *
   * @noRailsEquivalent PERMANENT
   */
  async rmtree(): Promise<this> {
    await FileUtils.rmRfAsync(this._path);
    return this;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:981` `path_size` */
  size(): number {
    return File.size(this._path);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/pathname/pathname.c:990` `path_size_p`
   *
   * @noRailsEquivalent PERMANENT
   */
  isSize(): number | null {
    return File.isSize(this._path);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/pathname/pathname.c:440` `path_readlines`
   *
   * @noRailsEquivalent PERMANENT
   */
  async readlines(): Promise<string[]> {
    return IO.readlinesAsync(this._path);
  }

  private chopBasename(path: string): [string, string] | null {
    const base = File.basename(path);
    if (/^\/?$/.test(base)) {
      return null;
    } else {
      return [path.slice(0, path.lastIndexOf(base)), base];
    }
  }

  private prependPrefix(prefix: string, relpath: string): string {
    if (relpath === "") {
      return File.dirname(prefix);
    } else if (SEPARATOR_PAT.test(prefix)) {
      prefix = File.dirname(prefix);
      if (File.basename(prefix + "a") !== "a") prefix = File.join(prefix, "");
      return prefix + relpath;
    } else {
      return prefix + relpath;
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:94` */
  cleanpath(considerSymlink = false): Pathname {
    if (considerSymlink) {
      return this.cleanpathConservative();
    } else {
      return this.cleanpathAggressive();
    }
  }

  private cleanpathAggressive(): Pathname {
    const path = this._path;
    const names: string[] = [];
    let pre = path;
    let r: [string, string] | null;
    while ((r = this.chopBasename(pre))) {
      let base: string;
      [pre, base] = r;
      switch (base) {
        case ".":
          break;
        case "..":
          names.unshift(base);
          break;
        default:
          if (names[0] === "..") {
            names.shift();
          } else {
            names.unshift(base);
          }
      }
    }
    if (SEPARATOR_PAT.test(File.basename(pre))) {
      while (names[0] === "..") names.shift();
    }
    return new Pathname(this.prependPrefix(pre, File.join(...names)));
  }

  private isHasTrailingSeparator(path: string): boolean {
    const r = this.chopBasename(path);
    if (r) {
      const [pre, basename] = r;
      return pre.length + basename.length < path.length;
    } else {
      return false;
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:297` `descend` */
  *descend(): Generator<Pathname> {
    const vs: Pathname[] = [];
    for (const v of this.ascend()) vs.push(v);
    for (const v of vs.reverse()) yield v;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:330` `ascend` */
  *ascend(): Generator<Pathname> {
    let path = this._path;
    yield this;
    let r: [string, string] | null;
    while ((r = this.chopBasename(path))) {
      [path] = r;
      if (path.length === 0) break;
      const d = this.chopBasename(path);
      let delTrailingSeparator: string;
      if (d) {
        const [pre, basename] = d;
        delTrailingSeparator = pre + basename;
      } else if (/\/+$/.test(path)) {
        delTrailingSeparator = path.replace(/\/+$/, "") + /\/*$/.exec(File.dirname(path))![0];
      } else {
        delTrailingSeparator = path;
      }
      yield new (this.constructor as typeof Pathname)(delTrailingSeparator);
    }
  }

  private addTrailingSeparator(path: string): string {
    if (File.basename(path + "a") === "a") {
      return path;
    } else {
      return File.join(path, "");
    }
  }

  private cleanpathConservative(): Pathname {
    const path = this._path;
    const names: string[] = [];
    let pre = path;
    let r: [string, string] | null;
    while ((r = this.chopBasename(pre))) {
      let base: string;
      [pre, base] = r;
      if (base !== ".") names.unshift(base);
    }
    if (SEPARATOR_PAT.test(File.basename(pre))) {
      while (names[0] === "..") names.shift();
    }
    if (names.length === 0) {
      return new Pathname(File.dirname(pre));
    } else {
      if (names.at(-1) !== ".." && File.basename(path) === ".") {
        names.push(".");
      }
      const result = this.prependPrefix(pre, File.join(...names));
      if (!/^(?:\.|\.\.)$/.test(names.at(-1)!) && this.isHasTrailingSeparator(path)) {
        return new Pathname(this.addTrailingSeparator(result));
      } else {
        return new Pathname(result);
      }
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:218` `root?` */
  isRoot(): boolean {
    return this.chopBasename(this._path) == null && this._path.includes(File.SEPARATOR);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:233` */
  isAbsolute(): boolean {
    return ABSOLUTE_PATH.test(this._path);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:356` `+` */
  plusOp(other: Pathname | string): Pathname {
    if (!(other instanceof Pathname)) other = new Pathname(other);
    return new Pathname(this.plus(this._path, other.toString()));
  }

  private plus(path1: string, path2: string): string {
    let prefix2 = path2;
    const indexList2: number[] = [];
    const basenameList2: string[] = [];
    let r2: [string, string] | null;
    while ((r2 = this.chopBasename(prefix2))) {
      let basename2: string;
      [prefix2, basename2] = r2;
      indexList2.unshift(prefix2.length);
      basenameList2.unshift(basename2);
    }
    if (prefix2 !== "") return path2;
    let prefix1 = path1;
    for (;;) {
      while (basenameList2.length > 0 && basenameList2[0] === ".") {
        indexList2.shift();
        basenameList2.shift();
      }
      const r1 = this.chopBasename(prefix1);
      if (!r1) break;
      let basename1: string;
      [prefix1, basename1] = r1;
      if (basename1 === ".") continue;
      if (basename1 === ".." || basenameList2.length === 0 || basenameList2[0] !== "..") {
        prefix1 = prefix1 + basename1;
        break;
      }
      indexList2.shift();
      basenameList2.shift();
    }
    let r1: [string, string] | boolean | null = this.chopBasename(prefix1);
    if (!r1 && (r1 = SEPARATOR_PAT.test(File.basename(prefix1)))) {
      while (basenameList2.length > 0 && basenameList2[0] === "..") {
        indexList2.shift();
        basenameList2.shift();
      }
    }
    if (basenameList2.length > 0) {
      const suffix2 = path2.slice(indexList2[0]);
      return r1 ? File.join(prefix1, suffix2) : prefix1 + suffix2;
    } else {
      return r1 ? prefix1 : File.dirname(prefix1);
    }
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:416` */
  join(...args: (Pathname | string)[]): Pathname {
    if (args.length === 0) return this;
    const last = args.pop()!;
    let result = last instanceof Pathname ? last : new Pathname(last);
    if (result.isAbsolute()) return result;
    for (let arg of args.reverse()) {
      if (!(arg instanceof Pathname)) arg = new Pathname(arg);
      result = arg.plusOp(result);
      if (result.isAbsolute()) return result;
    }
    return this.plusOp(result);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/lib/pathname.rb:517` */
  relativePathFrom(baseDirectory: Pathname | string): Pathname {
    if (!(baseDirectory instanceof Pathname)) baseDirectory = new Pathname(baseDirectory);
    const destDirectory = this.cleanpath().toString();
    baseDirectory = baseDirectory.cleanpath().toString();
    let destPrefix = destDirectory;
    const destNames: string[] = [];
    let r: [string, string] | null;
    while ((r = this.chopBasename(destPrefix))) {
      let basename: string;
      [destPrefix, basename] = r;
      if (basename !== ".") destNames.unshift(basename);
    }
    let basePrefix = baseDirectory;
    const baseNames: string[] = [];
    while ((r = this.chopBasename(basePrefix))) {
      let basename: string;
      [basePrefix, basename] = r;
      if (basename !== ".") baseNames.unshift(basename);
    }
    if (destPrefix !== basePrefix) {
      throw new ArgumentError(
        `different prefix: ${rbInspect(destPrefix)} and ${rbInspect(baseDirectory)}`,
      );
    }
    while (destNames.length > 0 && baseNames.length > 0 && destNames[0] === baseNames[0]) {
      destNames.shift();
      baseNames.shift();
    }
    if (baseNames.includes("..")) {
      throw new ArgumentError(`base_directory has ..: ${rbInspect(baseDirectory)}`);
    }
    baseNames.fill("..");
    const relpathNames = [...baseNames, ...destNames];
    if (relpathNames.length === 0) {
      return new Pathname(".");
    } else {
      return new Pathname(File.join(...relpathNames));
    }
  }
}

type PathnameArg = string | Uint8Array | { toPath(): string };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface PathnameFactory extends Pathname {}

/** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/ext/pathname/pathname.c:1511` `rb_cPathname` */
const PathnameFactory = new Proxy(Pathname, {
  apply(_target, _thisArg, [str]: [PathnameArg]): PathnameFactory {
    if (rbObjClass(str) === PathnameFactory) return str as PathnameFactory;
    return new PathnameFactory(str);
  },
}) as unknown as Omit<typeof Pathname, "prototype"> & {
  new (arg: PathnameArg): PathnameFactory;
  (str: PathnameArg): PathnameFactory;
  readonly prototype: PathnameFactory;
};

Pathname.prototype.constructor = PathnameFactory;

export { PathnameFactory as Pathname };
