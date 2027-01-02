import { constSet } from "./include.js";
import { TopLevel } from "./object.js";
import { env, getProcessAdapter } from "./process-adapter.js";
import { ArgumentError } from "./argument-error.js";
import { Encoding } from "./encoding.js";
import { Errno } from "./errno.js";
import { getFs, getPath } from "./fs-adapter.js";
import type { FsStatResult } from "./fs-adapter.js";
import { getOs } from "./os-adapter.js";
import { doWriteconv, FMODE_WRITABLE, IO } from "./io.js";
import { IOError } from "./io-error.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { rbGetPath, type PathLike } from "./get-path.js";
import { strNew } from "./string/bytes.js";

const FLOCK_OPERATIONS: Record<number, "ex" | "exnb" | "sh" | "shnb" | "un"> = {
  1: "sh",
  2: "ex",
  5: "shnb",
  6: "exnb",
  8: "un",
  12: "un",
};

/** `FMODE_SETENC_BY_BOM` (`vendor/ruby/v3.3.11/include/ruby/io.h:368`). */
const FMODE_SETENC_BY_BOM = 0x00100000;

export { rbGetPath, type PathLike };

/**
 * `rb_stat` (`vendor/ruby/v3.3.11/file.c:1296`), which `fstat`s an open stream and
 * `stat`s a name, answering `< 0` — `null` here — where the call fails.
 */
function rbStat(file: IO | string): FsStatResult | null {
  try {
    return typeof file === "string" ? getFs().statSync(file) : file.stat();
  } catch {
    return null;
  }
}

async function rbStatAsync(file: IO | string): Promise<FsStatResult | null> {
  try {
    if (typeof file !== "string") return file.stat();
    const fs = getFs();
    return fs.stat ? await fs.stat(file) : fs.statSync(file);
  } catch {
    return null;
  }
}

/**
 * `isdirsep` (`vendor/ruby/v3.3.11/file.c:3306,3311`) — `'/'` on every platform, and
 * `FILE_ALT_SEPARATOR` as well where the build defines one (`file.c:3303`).
 */
function isdirsep(c: string): boolean {
  return c === File.SEPARATOR || c === File.ALT_SEPARATOR;
}

/**
 * `chompdirsep` (`vendor/ruby/v3.3.11/file.c:3484`), which answers the path without
 * the run of separators that terminates it, and the whole path where none
 * does.
 */
function chompdirsep(path: string): string {
  let end = path.length;
  while (end > 0 && isdirsep(path[end - 1])) end--;
  return path.slice(0, end);
}

type FileJoinArg = string | PathLike | readonly FileJoinArg[];

const joining = new Set<readonly FileJoinArg[]>();

/**
 * `file_inspect_join` (`vendor/ruby/v3.3.11/file.c:5006`), the `rb_exec_recursive`
 * callback that joins a nested Array component.
 */
function fileInspectJoin(ary: readonly FileJoinArg[], arg: readonly FileJoinArg[]): string {
  if (joining.has(arg) || ary === arg) throw new ArgumentError("recursive array");
  joining.add(arg);
  try {
    return rbFileJoin(arg);
  } finally {
    joining.delete(arg);
  }
}

/** `rb_file_join` (`vendor/ruby/v3.3.11/file.c:5013`). */
function rbFileJoin(ary: readonly FileJoinArg[]): string {
  if (ary.length === 0) return "";
  let result = "";
  for (let i = 0; i < ary.length; i++) {
    let tmp = ary[i];
    if (typeof tmp !== "string") {
      if (ary === tmp) throw new ArgumentError("recursive array");
      tmp = Array.isArray(tmp)
        ? fileInspectJoin(ary, tmp as readonly FileJoinArg[])
        : rbGetPath(tmp);
    }
    if (i !== 0) {
      const tail = chompdirsep(result);
      if (isdirsep(tmp.charAt(0))) result = tail;
      else if (tail.length === result.length) result = `${result}${File.SEPARATOR}`;
    }
    result = `${result}${tmp}`;
  }
  return result;
}

/**
 * `to_uid` (`vendor/ruby/v3.3.11/file.c:2661`), which maps a `nil` owner onto `-1` —
 * the id `chown(2)` reads as "leave this one unchanged".
 */
function toUid(u: number | null): number {
  if (u == null) return -1;
  return u;
}

/** `to_gid` (`vendor/ruby/v3.3.11/file.c:2670`), `to_uid`'s group half. */
function toGid(g: number | null): number {
  if (g == null) return -1;
  return g;
}

/**
 * The keyword hash `rb_scan_open_args` scans off `File.open`'s arguments
 * (`vendor/ruby/v3.3.11/io.c:8088`), as far as `rb_io_extract_modeenc` reads
 * it: `mode:` (`io.c:6923`), `binmode:` (`io.c:6834`), `perm:` and
 * `external_encoding:`.
 */
export interface FileOpenOpt {
  mode?: string | number;
  binmode?: boolean;
  perm?: number;
  externalEncoding?: Encoding | string;
}

/**
 * `File` (`vendor/ruby/v3.3.11/file.c:7354` `rb_cFile`), the sliver of it trails calls.
 *
 * Rails reaches the filesystem through this class — `File.exist?(key)` in
 * `vendor/rails/v8.1.4.1/activesupport/lib/active_support/cache/file_store.rb:126`,
 * `File.join(cache_path, ...)` at `file_store.rb:186`,
 * `File.realpath(dir)` at `file_store.rb:197` — so trails reaches it through a
 * class of the same name rather than through members named after node's `fs`.
 * The backend a member lands on is the `FsAdapter` contract in
 * `./fs-adapter.js`; a platform registers one, and nothing here names a
 * runtime.
 *
 * Only the members ported bodies call are here. `File::SEPARATOR` is `"/"` on
 * every platform (`vendor/ruby/v3.3.11/file.c:7427`); the backslash is
 * `File::ALT_SEPARATOR`, which is `nil` off DOSISH (`file.c:7435`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `File` (`vendor/ruby/v3.3.11/file.c:7354`),
 * which Rails calls without defining, so no Rails or gem file declares the
 * class this file's single export lives in.
 */
export class File extends IO {
  /**
   * `rb_file_initialize` (`vendor/ruby/v3.3.11/io.c:9616`) over `rb_open_file`
   * (`io.c:8102`): `File.new(filename, mode = "r", opt)` opens the named file.
   * Ruby's mode string carries the binary flag node's `flags` has no letter
   * for, so `b` is dropped from the flags and recorded on the stream instead
   * (`rb_io_binmode`, `io.c:6311`), and everything after the first `:` is
   * `parse_mode_enc`'s encoding (`io.c:6667,6883-6886`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.new`
   * (`vendor/ruby/v3.3.11/io.c:9616`).
   *
   * An Integer `fileName` is `rb_file_initialize`'s fd arm, `rb_io_initialize`
   * over a descriptor already open, which has no path.
   */
  constructor(
    fileName: string | number,
    mode: string | number | FileOpenOpt = "r",
    opt?: FileOpenOpt,
  ) {
    if (typeof mode === "object") {
      opt = mode;
      mode = opt.mode ?? "r";
      if (opt.binmode === true && typeof mode === "string")
        mode = mode.replace(/^[^:]*/, (m) => (m.includes("b") ? m : `${m}b`));
    }
    const colon = typeof mode === "number" ? -1 : mode.indexOf(":");
    const estr = colon === -1 ? null : (mode as string).slice(colon + 1);
    const vmode = colon === -1 ? mode : (mode as string).slice(0, colon);
    const oflags = typeof vmode === "number" ? vmode : vmode.replace(/b/g, "");
    if (typeof fileName === "number") super(fileName, null, mode);
    else super(getFs().openSync(fileName, oflags, opt?.perm), fileName, mode);
    if (typeof vmode === "number" ? opt?.binmode === true : vmode.includes("b")) this.binmode();
    if (estr !== null) this.setEncoding(estr);
    else if (opt?.externalEncoding != null) this.setEncoding(opt.externalEncoding);
    if (this.mode & FMODE_SETENC_BY_BOM) this.ioSetEncodingByBom();
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:7427` — `File::SEPARATOR`, `"/"` on every platform.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::SEPARATOR`.
   */
  static readonly SEPARATOR = "/";

  /**
   * `vendor/ruby/v3.3.11/file.c:7433` — `File::ALT_SEPARATOR`, the `'\\'` of
   * `FILE_ALT_SEPARATOR` (`file.c:3303`) where the build is DOSISH, and `nil`
   * everywhere else (`file.c:7435`). The platform answer comes from the
   * registered path backend's separator rather than from a runtime global.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::ALT_SEPARATOR`.
   */
  static get ALT_SEPARATOR(): string | null {
    return getPath().sep === "\\" ? "\\" : null;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:7440` — `File::PATH_SEPARATOR`, the `';'` of a DOSISH
   * build and `':'` everywhere else. The platform answer comes from the
   * registered path backend's separator, as `ALT_SEPARATOR` above does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::PATH_SEPARATOR`.
   */
  static get PATH_SEPARATOR(): string {
    return getPath().sep === "\\" ? ";" : ":";
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::RDONLY` (`vendor/ruby/v3.3.11/file.c:7775`). */
  static get RDONLY(): number {
    return getFs().constants.O_RDONLY;
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::WRONLY` (`vendor/ruby/v3.3.11/file.c:7777`). */
  static get WRONLY(): number {
    return getFs().constants.O_WRONLY;
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::RDWR` (`vendor/ruby/v3.3.11/file.c:7779`). */
  static get RDWR(): number {
    return getFs().constants.O_RDWR;
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::APPEND` (`vendor/ruby/v3.3.11/file.c:7781`). */
  static get APPEND(): number {
    return getFs().constants.O_APPEND;
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::CREAT` (`vendor/ruby/v3.3.11/file.c:7783`). */
  static get CREAT(): number {
    return getFs().constants.O_CREAT;
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::EXCL` (`vendor/ruby/v3.3.11/file.c:7785`). */
  static get EXCL(): number {
    return getFs().constants.O_EXCL;
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File::TRUNC` (`vendor/ruby/v3.3.11/file.c:7794`). */
  static get TRUNC(): number {
    return getFs().constants.O_TRUNC;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:7839` — `File::LOCK_SH`, the shared-lock
   * operation `File#flock` takes (`file.c:5192`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT — Ruby core `File::LOCK_SH`.
   */
  static readonly LOCK_SH = 1;

  /**
   * `vendor/ruby/v3.3.11/file.c:7841` — `File::LOCK_EX`, the exclusive-lock operation
   * `File#flock` takes (`file.c:5198`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT — Ruby core `File::LOCK_EX`.
   */
  static readonly LOCK_EX = 2;

  /**
   * `vendor/ruby/v3.3.11/file.c:7843` — `File::LOCK_UN`, the release operation
   * `File#flock` takes (`file.c:5204`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT — Ruby core `File::LOCK_UN`.
   */
  static readonly LOCK_UN = 8;

  /**
   * `vendor/ruby/v3.3.11/file.c:7845` — `File::LOCK_NB`, which makes `File#flock`
   * answer `false` rather than wait (`file.c:5201`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT — Ruby core `File::LOCK_NB`.
   */
  static readonly LOCK_NB = 4;

  /**
   * `vendor/ruby/v3.3.11/dir.c:3678` — a backslash is an ordinary character, not an escape.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::FNM_NOESCAPE`.
   */
  static readonly FNM_NOESCAPE = 0x01;

  /**
   * `vendor/ruby/v3.3.11/dir.c:3682` — `*`, `?` and a bracket stop at `/`, and `**` + `/` walks elements.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::FNM_PATHNAME`.
   */
  static readonly FNM_PATHNAME = 0x02;

  /**
   * `vendor/ruby/v3.3.11/dir.c:3686` — a wildcard may match a leading period.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::FNM_DOTMATCH`.
   */
  static readonly FNM_DOTMATCH = 0x04;

  /**
   * `vendor/ruby/v3.3.11/dir.c:3674` — case-insensitive matching.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::FNM_CASEFOLD`.
   */
  static readonly FNM_CASEFOLD = 0x08;

  /**
   * `vendor/ruby/v3.3.11/dir.c:222-226` — `FNM_CASEFOLD` on a case-folding filesystem
   * and `0` otherwise, which is the arm `Entry_#descendant_directory?` selects
   * on (`vendor/ruby/v3.3.11/lib/fileutils.rb:2453`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::FNM_SYSCASE`.
   */
  static readonly FNM_SYSCASE = 0;

  /**
   * `vendor/ruby/v3.3.11/dir.c:3690` — `{a,b}` alternation, expanded by `ruby_brace_expand` (`dir.c:3471-3478`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File::FNM_EXTGLOB`.
   */
  static readonly FNM_EXTGLOB = 0x10;

  /**
   * `vendor/ruby/v3.3.11/file.c:1806` `rb_file_exist_p`, which is `rb_stat(fname)`
   * against a FOLLOWED symlink — so a broken symlink is `false` even though
   * `File.symlink?` is `true`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.exist?`
   * (`vendor/ruby/v3.3.11/file.c:1806`).
   */
  static isExist(fileName: string | PathLike): boolean {
    return getFs().existsSync(rbGetPath(fileName));
  }

  /**
   * {@link File.isExist} over the backend's async `exists`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.exist?`
   * (`vendor/ruby/v3.3.11/file.c:1806`).
   */
  static async isExistAsync(fileName: string): Promise<boolean> {
    return getFs().exists(fileName);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2196` `rb_file_identical_p` — `false` unless both
   * names stat successfully and report the same `st_dev` and `st_ino`
   * (`file.c:2201-2205`). Either argument may be an open stream, which
   * `rb_stat` (`file.c:1296`) `fstat`s instead. An adapter that reports no
   * device identity cannot answer, so it answers `false`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.identical?`
   * (`vendor/ruby/v3.3.11/file.c:2196`).
   */
  static isIdentical(fileName1: IO | string, fileName2: IO | string): boolean {
    const st1 = rbStat(fileName1);
    const st2 = rbStat(fileName2);
    if (!st1 || !st2) return false;
    if (st1.dev == null || st1.ino == null) return false;
    if (st1.dev !== st2.dev) return false;
    if (st1.ino !== st2.ino) return false;
    return true;
  }

  /**
   * {@link File.isDirectory} over the backend's async `stat`: any failed stat
   * answers `false`, as `rb_file_directory_p` does (`file.c:1622`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.directory?`
   * (`vendor/ruby/v3.3.11/file.c:1615`).
   */
  static async isDirectoryAsync(fileName: string): Promise<boolean> {
    try {
      return (await getFs().stat!(fileName)).isDirectory();
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1615` `rb_file_directory_p`, which answers `false`
   * rather than raising when the stat fails (`file.c:1622`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.directory?`
   * (`vendor/ruby/v3.3.11/file.c:1615`).
   */
  static isDirectory(fileName: string): boolean {
    try {
      return getFs().statSync(fileName).isDirectory();
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1966` `rb_file_executable_p`, which is
   * `rb_eaccess(fname, X_OK) >= 0`: the backend's `File::Stat#executable?`
   * (`file.c:2244`), and `false` where the stat fails.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.executable?`
   * (`vendor/ruby/v3.3.11/file.c:1966`).
   */
  static isExecutable(fileName: string): boolean {
    try {
      return getFs().statSync(fileName).isExecutable();
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1723` `rb_file_symlink_p`, which `lstat`s the name and
   * answers `false` rather than raising when the `lstat` fails
   * (`file.c:1730`), the way its {@link File.isDirectory} neighbour does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.symlink?`
   * (`vendor/ruby/v3.3.11/file.c:1723`).
   */
  static isSymlink(fileName: string): boolean {
    try {
      return getFs().lstatSync(fileName).isSymbolicLink?.() === true;
    } catch {
      return false;
    }
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `File.file?`
   * (`vendor/ruby/v3.3.11/file.c:2009`), over the backend's async `stat`.
   */
  static async isFileAsync(fileName: string): Promise<boolean> {
    const fs = getFs();
    try {
      return (await fs.stat!(fileName)).isFile();
    } catch {
      return false;
    }
  }

  /**
   * {@link File.isIdentical} over the backend's async `stat`, which is the
   * form a caller on the async fs path awaits; a backend with no async `stat`
   * is read through its sync one. A stream argument is still `fstat`ed, as
   * `rb_stat` (`vendor/ruby/v3.3.11/file.c:1296`) does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.identical?`
   * (`vendor/ruby/v3.3.11/file.c:2196`).
   */
  static async isIdenticalAsync(fileName1: IO | string, fileName2: IO | string): Promise<boolean> {
    const st1 = await rbStatAsync(fileName1);
    const st2 = await rbStatAsync(fileName2);
    if (!st1 || !st2) return false;
    if (st1.dev == null || st1.ino == null) return false;
    if (st1.dev !== st2.dev) return false;
    if (st1.ino !== st2.ino) return false;
    return true;
  }

  /**
   * {@link File.isSymlink} over the backend's async `lstat`, `false` on a
   * failed `lstat`; a backend with no async `lstat` is read through its sync
   * one.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.symlink?`
   * (`vendor/ruby/v3.3.11/file.c:1670`).
   */
  static async isSymlinkAsync(fileName: string): Promise<boolean> {
    try {
      const fs = getFs();
      const st = fs.lstat ? await fs.lstat(fileName) : fs.lstatSync(fileName);
      return st.isSymbolicLink?.() === true;
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2009` `rb_file_file_p`, `false` on a failed stat.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.file?`
   * (`vendor/ruby/v3.3.11/file.c:2009`).
   */
  static isFile(fileName: string): boolean {
    try {
      return getFs().statSync(fileName).isFile();
    } catch {
      return false;
    }
  }

  /**
   * {@link File.isReadable} over the backend's async `access`, `rb_eaccess(fname, R_OK)`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.readable?`
   * (`vendor/ruby/v3.3.11/file.c:1826`).
   */
  static async isReadableAsync(fileName: string): Promise<boolean> {
    try {
      await getFs().accessAsync!(fileName, 4);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * {@link File.isExecutable} over the backend's async `access`, `rb_eaccess(fname, X_OK)`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.executable?`
   * (`vendor/ruby/v3.3.11/file.c:1966`).
   */
  static async isExecutableAsync(fileName: string): Promise<boolean> {
    try {
      await getFs().accessAsync!(fileName, 1);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1826` `rb_file_readable_p`, which is
   * `rb_eaccess(fname, R_OK) >= 0` and so is `false` both for a file that is
   * not there and for one the effective user cannot read. `R_OK` is POSIX's
   * `4` rather than a Ruby constant. A backend with no access check has no
   * `accessSync`, and there existence is all that can be answered.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.readable?`
   * (`vendor/ruby/v3.3.11/file.c:1826`).
   */
  static isReadable(fileName: string): boolean {
    const fs = getFs();
    if (!fs.accessSync) return fs.existsSync(fileName);
    try {
      fs.accessSync(fileName, 4);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1329` `rb_file_s_stat`, which RAISES `Errno::ENOENT`
   * rather than answering `nil` when the path is not there — the predicates
   * above are the arms that swallow it.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.stat`
   * (`vendor/ruby/v3.3.11/file.c:1329`).
   */
  static stat(fileName: string): FsStatResult {
    return getFs().statSync(fileName);
  }

  /**
   * {@link File.stat} over the backend's async `stat`, falling back to its
   * `statSync`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.stat`
   * (`vendor/ruby/v3.3.11/file.c:1329`).
   */
  static async statAsync(fileName: string): Promise<FsStatResult> {
    const fs = getFs();
    return fs.stat ? await fs.stat(fileName) : fs.statSync(fileName);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2028` `rb_file_zero_p`, which answers `false`
   * rather than raising when the stat fails.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `FileTest.empty?` (`vendor/ruby/v3.3.11/file.c:7368`).
   */
  static isEmpty(fileName: string): boolean {
    try {
      return File.stat(fileName).size === 0;
    } catch {
      return false;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1305` `rb_file_s_size` — the byte size of the named
   * file, which is `File.stat(file_name).size`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.size`
   * (`vendor/ruby/v3.3.11/file.c:1305`).
   */
  static size(fileName: string): number {
    return File.stat(fileName).size;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2047` `rb_file_size_p` — `File.size?`, `nil` both when
   * the file is missing AND when it is empty, which is what makes it a
   * three-state answer rather than a size.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.size?`
   * (`vendor/ruby/v3.3.11/file.c:2047`).
   */
  static isSize(fileName: string): number | null {
    let size: number;
    try {
      size = File.stat(fileName).size;
    } catch {
      return null;
    }
    return size === 0 ? null : size;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:15418`, where `rb_cFile` registers `rb_io_s_open`
   * (`io.c:8148`): with a block the stream is closed once the block returns
   * and the block's value is the answer. Ruby's mode string carries the
   * binary flag node's `flags` has no letter for, so `b` is dropped from the
   * flags and recorded on the stream instead (`rb_io_binmode`, `io.c:6311`),
   * where {@link IO#write} reads it.
   *
   * `rb_io_s_open` takes the `opt` hash Ruby's `File.open(filename, mode, opt)`
   * form passes through to `open(2)`, of which `perm:` is the mode
   * `Tempfile#initialize` sets to `0600` (`vendor/ruby/v3.3.11/lib/tempfile.rb:158`)
   * and `external_encoding:` the stream's external encoding
   * (`rb_io_extract_encoding_option`, `io.c:6725,6750`).
   * An Integer `mode` is the `O_*` flags themselves (`rb_io_extract_modeenc`,
   * `io.c:6871-6875`), {@link File.CREAT} and its siblings.
   * `mode` defaults to `"r"` (`rb_open_file`, `vendor/ruby/v3.3.11/io.c:8102`); a caller that
   * skips it passes `undefined`.
   * Ruby's block is a block and its `opt` a trailing argument; TypeScript has
   * only the one trailing position for both, so the third parameter is either,
   * discriminated by `typeof`, and a block that follows an `opt` is the fourth.
   *
   * The mode string carries that encoding too — everything after the first
   * `:` is `parse_mode_enc`'s `"enc"`, `"enc2:enc"` or `"enc:-"`
   * (`io.c:6667,6883-6886`), which {@link IO#setEncoding} parses.
   *
   * `rb_io_s_open` closes the stream through `rb_ensure` once the block has
   * finished. A block that returns a promise has not finished until it
   * settles, so the close waits for it — otherwise an async block would write
   * to a closed stream.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.open`
   * (`vendor/ruby/v3.3.11/io.c:8148`).
   */
  static open(fileName: string, mode?: string | number | FileOpenOpt, opt?: FileOpenOpt): File;
  static open<T>(
    fileName: string,
    mode: string | number | FileOpenOpt | undefined,
    block: (file: File) => T,
  ): T;
  static open<T>(
    fileName: string,
    mode: string | number | FileOpenOpt | undefined,
    opt: FileOpenOpt,
    block: (file: File) => T,
  ): T;
  static open<T>(
    fileName: string,
    mode: string | number | FileOpenOpt = "r",
    blockOrOpt?: ((file: File) => T) | FileOpenOpt,
    optBlock?: (file: File) => T,
  ): T | File {
    const block = typeof blockOrOpt === "function" ? blockOrOpt : optBlock;
    const opt = typeof blockOrOpt === "function" ? undefined : blockOrOpt;
    const file = new File(fileName, mode, opt);
    if (!block) return file;
    let result: T;
    try {
      result = block(file);
    } catch (error) {
      file.close();
      throw error;
    }
    if (result instanceof Promise) {
      return result.finally(() => file.close()) as T;
    }
    file.close();
    return result;
  }

  /**
   * {@link File.open} over the backend's async open, for a caller whose block
   * reads with {@link IO#eachAsync}. The stream closes once the block settles.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.open`
   * (`vendor/ruby/v3.3.11/io.c:8148`).
   */
  static async openAsync<F extends File>(
    this: new (fileName: number, mode?: string | number | FileOpenOpt, opt?: FileOpenOpt) => F,
    fileName: string,
    mode?: string | number | FileOpenOpt,
    opt?: FileOpenOpt,
  ): Promise<F>;
  static async openAsync<T>(
    fileName: string,
    mode: string | number | FileOpenOpt | undefined,
    block: (file: File) => T | Promise<T>,
  ): Promise<T>;
  static async openAsync<T>(
    fileName: string,
    mode: string | number | FileOpenOpt | undefined,
    opt: FileOpenOpt,
    block: (file: File) => T | Promise<T>,
  ): Promise<T>;
  static async openAsync<T>(
    fileName: string,
    mode: string | number | FileOpenOpt = "r",
    blockOrOpt?: ((file: File) => T | Promise<T>) | FileOpenOpt,
    optBlock?: (file: File) => T | Promise<T>,
  ): Promise<T | File> {
    const block = typeof blockOrOpt === "function" ? blockOrOpt : optBlock;
    const opt = typeof blockOrOpt === "function" ? undefined : blockOrOpt;
    const perm = typeof mode === "object" ? mode.perm : opt?.perm;
    const vmode = typeof mode === "object" ? (mode.mode ?? "r") : mode;
    const oflags = typeof vmode === "number" ? vmode : vmode.split(":")[0].replace(/b/g, "");
    const fd = await getFs().openAsync(fileName, oflags, perm);
    let file: File;
    try {
      file = new this(fd, mode, opt);
    } catch (error) {
      getFs().closeSync(fd);
      throw error;
    }
    file.pathv = fileName;
    if (!block) return file;
    try {
      return await block(file);
    } finally {
      file.close();
    }
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:12200` `rb_io_s_read`, in its whole-file form: its `opt`
   * hash reaches `open_key_args` (`io.c:12163`), which opens the stream with
   * it — so `encoding:` is `rb_io_extract_encoding_option`'s external encoding
   * (`io.c:6725,6750`) and the read tags its String with it (`io_enc_str`,
   * `io.c:3123`), `ASCII-8BIT` being the one that answers the file's bytes.
   * `open_key_args` closes the stream through `rb_ensure` (`io.c:12180`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.read` (`IO.read`,
   * `vendor/ruby/v3.3.11/io.c:12200`).
   */
  static read(name: string): string;
  /** @noRailsEquivalent PERMANENT — Ruby core `File.read` (`vendor/ruby/v3.3.11/io.c:12200`). */
  static read(name: string, opt: { encoding?: Encoding | string }): string | Uint8Array;
  /** @noRailsEquivalent PERMANENT — Ruby core `File.read` (`vendor/ruby/v3.3.11/io.c:12200`). */
  static read(name: string, opt?: { encoding?: Encoding | string }): string | Uint8Array {
    const file = File.open(name, "r", { externalEncoding: opt?.encoding });
    try {
      return file.read();
    } finally {
      file.close();
    }
  }

  /**
   * {@link File.read} over the backend's async `readFile`, as UTF-8 text.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.read` (`IO.read`,
   * `vendor/ruby/v3.3.11/io.c:12200`).
   */
  static async readAsync(name: string): Promise<string> {
    return strNew(await getFs().readFile(name));
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:12063` `rb_io_s_foreach` in its block form: the stream
   * opens through `open_key_args` (`io.c:12163`), `rb_io_each_line`
   * (`io.c:4159`) yields each line with its separator retained, and
   * `rb_ensure` (`io.c:12180`) closes it. The file is read in chunks, never
   * whole, and split on its bytes so a character straddling two chunks survives.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.foreach` (`IO.foreach`,
   * `vendor/ruby/v3.3.11/io.c:12063`).
   */
  static foreach(name: string, block: (line: string) => void): null {
    const fs = getFs();
    const fd = fs.openSync(name, "r");
    try {
      const buffer = new Uint8Array(8192);
      let pos = 0;
      let rest = new Uint8Array(0);
      for (;;) {
        const read = fs.readSync(fd, buffer, 0, buffer.length, pos);
        if (read === 0) break;
        pos += read;
        const bytes = new Uint8Array(rest.length + read);
        bytes.set(rest);
        bytes.set(buffer.subarray(0, read), rest.length);
        let start = 0;
        let at;
        while ((at = bytes.indexOf(0x0a, start)) !== -1) {
          block(strNew(bytes.subarray(start, at + 1)));
          start = at + 1;
        }
        rest = bytes.slice(start);
      }
      if (rest.length > 0) block(strNew(rest));
    } finally {
      fs.closeSync(fd);
    }
    return null;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:12377` `rb_io_s_write`, which answers the number of
   * BYTES written rather than the string itself.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.write` (`IO.write`,
   * `vendor/ruby/v3.3.11/io.c:12377`).
   */
  static write(name: string, string: string): number {
    return File.binwrite(name, string);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:3202` `rb_file_s_unlink`, which answers the number of
   * files deleted and raises on the first failure.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.delete`
   * (`vendor/ruby/v3.3.11/file.c:3202`).
   */
  static delete(...files: string[]): number {
    for (const file of files) getFs().unlinkSync(file);
    return files.length;
  }

  /**
   * `File.unlink`, the same `rb_file_s_unlink` as {@link File.delete}
   * (`vendor/ruby/v3.3.11/file.c:7407`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.unlink`
   * (`vendor/ruby/v3.3.11/file.c:3202`).
   */
  static unlink(...files: string[]): number {
    return File.delete(...files);
  }

  /**
   * {@link File.write} over the backend's async `writeFile`, falling back to its
   * `writeFileSync`. `perm` is `IO.write`'s `perm:` option
   * (`vendor/ruby/v3.3.11/io.c:6953`), the mode a created file is opened with,
   * and `mode` its `mode:` open-mode string (`"wx"` is
   * `CREAT | EXCL | WRONLY`, raising `Errno::EEXIST` on an existing file).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.write` (`IO.write`,
   * `vendor/ruby/v3.3.11/io.c:12377`).
   */
  static async writeAsync(
    name: string,
    string: string | Uint8Array,
    { perm, mode }: { perm?: number; mode?: string } = {},
  ): Promise<number> {
    const fs = getFs();
    const bytes = typeof string === "string" ? doWriteconv(string, null) : string;
    if (fs.writeFile) await fs.writeFile(name, bytes, { mode: perm, flag: mode });
    else fs.writeFileSync(name, bytes, { mode: perm, flag: mode });
    return bytes.length;
  }

  /**
   * {@link File.delete} over the backend's async `unlink`, falling back to its
   * `unlinkSync`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.delete`
   * (`vendor/ruby/v3.3.11/file.c:3202`).
   */
  static async deleteAsync(...files: string[]): Promise<number> {
    const fs = getFs();
    for (const file of files) {
      if (fs.unlink) await fs.unlink(file);
      else fs.unlinkSync(file);
    }
    return files.length;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:3279` `rb_file_s_umask`, reading only. A backend
   * with no permission bits answers 0, as `chmod` below is a no-op there.
   *
   * @noRailsEquivalent PERMANENT
   */
  static umask(): number {
    return getProcessAdapter().umask?.() ?? 0;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2575` `rb_file_s_chmod`, which answers the number of
   * files whose mode was set. A backend with no permission bits has no
   * `chmodSync`, and there the call is a no-op.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.chmod`
   * (`vendor/ruby/v3.3.11/file.c:2575`).
   */
  static chmod(mode: number, ...files: string[]): number {
    for (const file of files) getFs().chmodSync?.(file, mode);
    return files.length;
  }

  /**
   * {@link File.chmod} over the backend's async `chmod`, falling back to its
   * `chmodSync`; a backend with no permission bits has neither, and there the
   * call is a no-op too.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.chmod`
   * (`vendor/ruby/v3.3.11/file.c:2575`).
   */
  static async chmodAsync(mode: number, ...files: string[]): Promise<number> {
    const fs = getFs();
    for (const file of files) {
      if (fs.chmod) await fs.chmod(file, mode);
      else fs.chmodSync?.(file, mode);
    }
    return files.length;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:3056` `rb_file_s_link`, which answers `0`
   * (`file.c:3066`) and raises `NotImplementedError` on a platform with no
   * `link(2)` — spelled here as a backend with no `link`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.link`
   * (`vendor/ruby/v3.3.11/file.c:3056`).
   */
  static async linkAsync(oldName: string, newName: string): Promise<number> {
    const fs = getFs();
    if (!fs.link) throw new NotImplementedError("link() function is unimplemented on this machine");
    await fs.link(oldName, newName);
    return 0;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:3086` `rb_file_s_symlink`, which answers `0`
   * (`file.c:3096`) and raises `NotImplementedError` on a platform with no
   * `symlink(2)` — spelled here as a backend with no `symlink`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.symlink`
   * (`vendor/ruby/v3.3.11/file.c:3086`).
   */
  static async symlinkAsync(oldName: string, newName: string): Promise<number> {
    const fs = getFs();
    if (!fs.symlink)
      throw new NotImplementedError("symlink() function is unimplemented on this machine");
    await fs.symlink(oldName, newName);
    return 0;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:3115` `rb_file_s_readlink`: the name of the file
   * the link `path` refers to. `rb_f_notimplement` stands in on a platform with
   * no `readlink(2)` (`file.c:3197`), spelled here as a backend with no
   * `readlinkSync`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.readlink`
   * (`vendor/ruby/v3.3.11/file.c:3115`).
   */
  static readlink(path: string): string {
    const fs = getFs();
    if (!fs.readlinkSync)
      throw new NotImplementedError("readlink() function is unimplemented on this machine");
    return fs.readlinkSync(path);
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `File.chown`
   * (`vendor/ruby/v3.3.11/file.c:2706`), over the backend's async `chown`.
   */
  static async chownAsync(owner: number | null, group: number | null, path: string): Promise<void> {
    const fs = getFs();
    if (fs.chown) await fs.chown(path, toUid(owner), toGid(group));
    else fs.chownSync?.(path, toUid(owner), toGid(group));
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `File.utime`
   * (`vendor/ruby/v3.3.11/file.c:2983`), over the backend's async `utimes`.
   */
  static async utimeAsync(atime: Date, mtime: Date, path: string): Promise<void> {
    const fs = getFs();
    if (fs.utimes) await fs.utimes(path, atime, mtime);
    else if (fs.utimesSync) fs.utimesSync(path, atime, mtime);
    else throw new NotImplementedError("utime() function is unimplemented on this machine");
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2706` `rb_file_s_chown`, which answers the number of
   * files whose owner was set. A `nil` owner or group is ignored
   * (`file.c:2698`) — `File.chown(nil, 100, "testfile")` — which `to_uid` /
   * `to_gid` (`file.c:2661,2670`) carry through as `-1`. A backend with no
   * ownership has no `chownSync`, and there the call is a no-op.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.chown`
   * (`vendor/ruby/v3.3.11/file.c:2706`).
   */
  static chown(owner: number | null, group: number | null, ...files: string[]): number {
    const uid = toUid(owner);
    const gid = toGid(group);
    for (const file of files) getFs().chownSync?.(file, uid, gid);
    return files.length;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:3231` `rb_file_s_rename`, which answers `0` and
   * replaces `to` when it already exists.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.rename`
   * (`vendor/ruby/v3.3.11/file.c:3231`).
   */
  static rename(from: string, to: string): number {
    getFs().renameSync(from, to);
    return 0;
  }

  /**
   * {@link File.rename} over the backend's async `rename`, falling back to its
   * `renameSync`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.rename`
   * (`vendor/ruby/v3.3.11/file.c:3231`).
   */
  static async renameAsync(from: string, to: string): Promise<number> {
    const fs = getFs();
    if (fs.rename) await fs.rename(from, to);
    else fs.renameSync(from, to);
    return 0;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2427` `rb_file_s_mtime`, the modification Time of a
   * FOLLOWED symlink — it raises `ENOENT` rather than answering `nil` when the
   * path does not exist.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.mtime`
   * (`vendor/ruby/v3.3.11/file.c:2427`).
   */
  static mtime(fileName: string | PathLike): Date {
    return getFs().statSync(rbGetPath(fileName)).mtime;
  }

  /**
   * {@link File.mtime} over the backend's async `stat`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.mtime`
   * (`vendor/ruby/v3.3.11/file.c:2427`).
   */
  static async mtimeAsync(fileName: string | PathLike): Promise<Date> {
    const fs = getFs();
    const path = rbGetPath(fileName);
    return (fs.stat ? await fs.stat(path) : fs.statSync(path)).mtime;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4559` `rb_file_s_realpath`, which resolves every
   * symlink and raises `ENOENT` when the path does not exist. A backend with
   * no symlink support has no `realpathSync`, and there the path resolves
   * lexically.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.realpath`
   * (`vendor/ruby/v3.3.11/file.c:4559`).
   */
  static realpath(pathname: string, dirString: string | null = null): string {
    if (dirString != null) pathname = File.expandPath(pathname, dirString);
    const fs = getFs();
    if (fs.realpathSync) return fs.realpathSync(pathname);
    return File.expandPath(pathname);
  }

  /**
   * {@link File.realpath} over the backend's async `realpath`, resolving
   * lexically where the backend has none.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.realpath`
   * (`vendor/ruby/v3.3.11/file.c:4559`).
   */
  static async realpathAsync(pathname: string): Promise<string> {
    const fs = getFs();
    if (fs.realpath) return await fs.realpath(pathname);
    return File.expandPath(pathname);
  }

  /**
   * `rb_file_s_realdirpath` (`vendor/ruby/v3.3.11/file.c:4580`).
   * @noRailsEquivalent PERMANENT
   */
  static realdirpath(pathname: string): string {
    const fs = getFs();
    try {
      return fs.realpathSync!(pathname);
    } catch (error) {
      if ((error as { code?: string }).code !== "ENOENT") throw error;
    }
    const [dir, base] = File.split(File.expandPath(pathname));
    let link: string | null;
    try {
      link = fs.readlinkSync!(pathname);
    } catch {
      link = null;
    }
    if (link != null) return File.realdirpath(File.expandPath(link, dir));
    return File.join(fs.realpathSync!(dir), base);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4580` `rb_file_s_realdirpath`, {@link File.realpath}
   * with the last component allowed to be missing, following a broken symlink
   * to its target.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.realdirpath`
   * (`vendor/ruby/v3.3.11/file.c:4580`).
   */
  static async realdirpathAsync(pathname: string): Promise<string> {
    const fs = getFs();
    try {
      return await fs.realpath!(pathname);
    } catch (error) {
      if ((error as { code?: string }).code !== "ENOENT") throw error;
    }
    const [dir, base] = File.split(File.expandPath(pathname));
    const link = await fs.readlink!(pathname).catch(() => null);
    if (link != null) return File.realdirpathAsync(File.expandPath(link, dir));
    return File.join(await fs.realpath!(dir), base);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:5013` `rb_file_join`, which is a STRING join and not
   * a path normalization: `File.join("a", "..", "b")` is `"a/../b"`, where
   * node's `path.join` answers `"b"`. A separator at the boundary is squeezed
   * to one (`file.c:5061-5067`) — `File.join("a//", "/b")` is `"a/b"` — and an
   * empty component keeps its separator, so `File.join("a", "")` is `"a/"`.
   * Both boundary arms test with `isdirsep`, so a `File::ALT_SEPARATOR` at the
   * boundary is a separator too: `File.join("a\\", "b")` is `"a\\b"` on
   * Windows and `"a\\/b"` on POSIX. An Array component is joined first and
   * spliced in (`file.c:5048-5054`), so an empty one contributes `""`:
   * `File.join("a", [], "b")` is `"a/b"`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.join`
   * (`vendor/ruby/v3.3.11/file.c:5013`).
   */
  static join(...args: FileJoinArg[]): string {
    return rbFileJoin(args);
  }

  /** @noRailsEquivalent PERMANENT — Ruby core `File.split` (`rb_file_s_split`, `vendor/ruby/v3.3.11/file.c:4999-5004`). */
  static split(path: string): [string, string] {
    return [File.dirname(path), File.basename(path)];
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4770` `rb_file_s_dirname`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.dirname`
   * (`vendor/ruby/v3.3.11/file.c:4770`).
   */
  static dirname(fileName: string): string {
    return getPath().dirname(fileName);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4705` `rb_file_s_basename`. The optional `suffix` is
   * stripped, and the literal `".*"` strips whatever extension is there
   * (`file.c:4664-4680`). A path of separators only answers `"/"`
   * (`vendor/ruby/v3.3.11/file.c:4625` `ruby_enc_find_basename`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.basename`
   * (`vendor/ruby/v3.3.11/file.c:4705`).
   */
  static basename(fileName: string | PathLike, suffix?: string): string {
    const name = rbGetPath(fileName);
    const base = /^\/+$/.test(name) ? "/" : getPath().basename(name);
    if (suffix === undefined) return base;
    if (suffix === ".*") {
      const extname = File.extname(base);
      return extname === "" ? base : base.slice(0, base.length - extname.length);
    }
    return base.endsWith(suffix) && base !== suffix
      ? base.slice(0, base.length - suffix.length)
      : base;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4954` `rb_file_s_extname`: a leading dot is not an
   * extension (`".bashrc"` is `""`) and a trailing dot is (`"b."` is `"."`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.extname`
   * (`vendor/ruby/v3.3.11/file.c:4954`).
   */
  static extname(fileName: string | PathLike): string {
    return getPath().extname(rbGetPath(fileName));
  }

  /**
   * `vendor/ruby/v3.3.11/dir.c:3457` `file_s_fnmatch` — `true` when `path` matches the
   * glob `pattern`. Under `FNM_EXTGLOB` the pattern is brace-expanded first and
   * the first alternative that matches wins (`dir.c:3471-3478`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.fnmatch`
   * (`vendor/ruby/v3.3.11/dir.c:3457`).
   */
  static fnmatch(pattern: string, path: string, flags: number = 0): boolean {
    if (flags & File.FNM_EXTGLOB) {
      return rubyBraceExpand(pattern, flags, (expanded) => fnmatch(expanded, path, flags));
    }
    return fnmatch(pattern, path, flags);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4126` `rb_file_s_expand_path`, which resolves
   * `fileName` against `dirString` — the working directory when it is omitted.
   * A leading `~` or `~user` in either is that user's home directory
   * (`rb_file_expand_path_internal`, `file.c:3753-3786`).
   * `HOME` is `~`, else the password database's entry for the login user
   * (`rb_default_home_dir`, `:3650`); `~user` reads the database alone
   * (`rb_home_dir_of`, `:3610`). The host exposes the login user's entry and
   * no other, so any other user raises. A host with no database takes the arm
   * for a build without `pwd.h` (`:3631`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.expand_path`
   * (`vendor/ruby/v3.3.11/file.c:4126`).
   */
  static expandPath(
    fileName: string | { toPath(): string },
    dirString?: string | { toPath(): string } | null,
  ): string {
    const fname = rbGetPath(fileName);
    if (fname.startsWith("~")) {
      let s = 1;
      while (s < fname.length && !isdirsep(fname[s])) s++;
      const user = fname.slice(1, s);
      let home: string | null | undefined;
      if (user === "") {
        home = env["HOME"];
        if (home == null) {
          const { userInfo } = getOs();
          if (userInfo == null) {
            throw new ArgumentError("couldn't find HOME environment -- expanding `~'");
          }
          home = userInfo()?.homedir;
          if (home == null) {
            throw new ArgumentError(`couldn't find home for uid \`${getProcessAdapter().uid?.()}'`);
          }
        }
      } else {
        const { userInfo } = getOs();
        if (userInfo != null) {
          const pwPtr = userInfo();
          if (pwPtr?.username === user) home = pwPtr.homedir;
        } else if (user.toLowerCase() === (env["USER"] ?? env["LOGNAME"])?.toLowerCase()) {
          home = env["HOME"];
        }
        if (home == null) throw new ArgumentError(`user ${user} doesn't exist`);
      }
      if (!File.isAbsolutePath(home)) {
        throw new ArgumentError(user === "" ? "non-absolute home" : `non-absolute home of ${user}`);
      }
      return getPath().resolve(home, `./${fname.slice(s)}`);
    }
    if (File.isAbsolutePath(fname)) return getPath().resolve(fname);
    return getPath().resolve(dirString == null ? getFs().cwd() : File.expandPath(dirString), fname);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:4210` `rb_file_s_absolute_path_p`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File.absolute_path?`
   * (`vendor/ruby/v3.3.11/file.c:4210`).
   */
  static isAbsolutePath(fileName: string | { toPath(): string }): boolean {
    const path = rbGetPath(fileName);
    return getPath().isAbsolute?.(path) ?? path.startsWith(File.SEPARATOR);
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:5301` `rb_file_flock`, which answers `0` once the lock
   * is held. Node has no `flock(2)`, so its backend runs `flock`, `perl` or BSD `lockf` on
   * the descriptor; the lock belongs to the open file, so the kernel frees it when
   * the file is closed or this process dies. `lockf` spins while it waits and unlocks
   * only after a command it ran, so it is asked again until it has the lock, and has
   * no shared lock. A backend with no advisory locking has no `flockSync`, and there
   * the stream is left unlocked, which is what an unlockable file already behaves
   * like.
   *
   * @internal
   * @noRailsEquivalent PERMANENT — Ruby core `File#flock`
   * (`vendor/ruby/v3.3.11/file.c:5301`).
   */
  flock(operation: number): number | false {
    if (this.fd < 0) throw new IOError("closed stream");
    const op = FLOCK_OPERATIONS[operation];
    if (op == null) throw new Errno.EINVAL(this.pathv ?? "", "rb_file_flock");
    if (getFs().flockSync?.(this.fd, op) === false) return false;
    return 0;
  }

  /**
   * {@link File#flock} over the backend's async `flock`, falling back to its
   * `flockSync`.
   *
   * @internal
   * @noRailsEquivalent PERMANENT — Ruby core `File#flock`
   * (`vendor/ruby/v3.3.11/file.c:5301`).
   */
  async flockAsync(operation: number): Promise<number | false> {
    const fs = getFs();
    const op = FLOCK_OPERATIONS[operation];
    if (!fs.flock || this.fd < 0 || op == null) {
      if (op !== "ex" && op !== "sh") return this.flock(operation);
      while (this.flock(operation | File.LOCK_NB) === false) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return 0;
    }
    const locked = await fs.flock(this.fd, op);
    if (this.fd < 0) throw new IOError("stream closed in another thread");
    return locked === false ? false : 0;
  }

  /**
   * `rb_file_truncate` (`vendor/ruby/v3.3.11/file.c:5173`) over the backend's
   * async `ftruncate`. A backend with none raises, as `rb_f_notimplement`
   * (`:5191`) does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File#truncate`
   * (`vendor/ruby/v3.3.11/file.c:5173`).
   */
  async truncateAsync(len: number): Promise<number> {
    if (!(this.mode & FMODE_WRITABLE)) throw new IOError("not opened for writing");
    const fs = getFs();
    if (!fs.ftruncate) {
      throw new NotImplementedError("truncate() function is unimplemented on this machine");
    }
    await fs.ftruncate(this.fd, len);
    return 0;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:1330` `rb_file_size` — `fstat(2)` of the open
   * descriptor, which is why it answers the bytes already written rather than
   * what a stale `File.stat` of the path would say.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File#size`
   * (`vendor/ruby/v3.3.11/file.c:1330`).
   */
  size(): number {
    return this.stat().size;
  }

  /**
   * `vendor/ruby/v3.3.11/file.c:2599` `rb_file_chmod`, which answers `0`. MRI
   * calls `fchmod(2)` on the descriptor; the `FsAdapter` contract has no
   * `fchmodSync`, so the open file's path takes the mode instead.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `File#chmod`
   * (`vendor/ruby/v3.3.11/file.c:2599`).
   */
  chmod(mode: number): number {
    getFs().chmodSync?.(this.path()!, mode);
    return 0;
  }
}

constSet(TopLevel, "File", File);

/**
 * `Inc(p, e, enc)` (`vendor/ruby/v3.3.11/dir.c:237`) — the cursor advance MRI spells
 * through `rb_enc_mbclen`, one whole character. A JS string is UTF-16, so an
 * astral character is the two code units of a surrogate pair.
 */
function inc(str: string, i: number): number {
  const cp = str.codePointAt(i);
  return i + (cp !== undefined && cp > 0xffff ? 2 : 1);
}

/**
 * The one whole character at `i` — what MRI's `memcmp(t1, s, r)`
 * (`vendor/ruby/v3.3.11/dir.c:277`) and `rb_enc_codepoint` (`dir.c:281`) read, where a
 * JS index reads one code unit.
 */
function charAt(str: string, i: number): string {
  const cp = str.codePointAt(i);
  return cp === undefined ? "" : String.fromCodePoint(cp);
}

/**
 * `bracket` (`vendor/ruby/v3.3.11/dir.c:240`), which answers the pattern index just
 * past the closing `]` when `s` is in the class, and `null` when it is not or
 * the class never closes. Its `FNM_CASEFOLD` arm casefolds against `p`, the
 * character AFTER `t1` (`dir.c:296`) — mirrored, not corrected.
 */
function bracket(
  p: number,
  pattern: string,
  s: number,
  string: string,
  flags: number,
): number | null {
  const nocase = flags & File.FNM_CASEFOLD;
  const escape = !(flags & File.FNM_NOESCAPE);
  let ok = false;
  let not = false;

  if (p >= pattern.length) return null;
  if (pattern[p] === "!" || pattern[p] === "^") {
    not = true;
    p++;
  }

  while (pattern[p] !== "]") {
    let t1 = p;
    if (escape && pattern[t1] === "\\") t1++;
    if (t1 >= pattern.length) return null;
    p = inc(pattern, t1);
    if (p >= pattern.length) return null;
    if (pattern[p] === "-" && pattern[p + 1] !== "]") {
      let t2 = p + 1;
      if (escape && pattern[t2] === "\\") t2++;
      if (t2 >= pattern.length) return null;
      p = inc(pattern, t2);
      if (ok) continue;
      if (charAt(pattern, t1) === charAt(string, s) || charAt(pattern, t2) === charAt(string, s)) {
        ok = true;
        continue;
      }
      if (compareChar(charAt(string, s), charAt(pattern, t1), nocase) < 0) continue;
      if (compareChar(charAt(string, s), charAt(pattern, t2), nocase) > 0) continue;
    } else {
      if (ok) continue;
      if (charAt(pattern, t1) === charAt(string, s)) {
        ok = true;
        continue;
      }
      if (!nocase) continue;
      if (compareChar(charAt(string, s), charAt(pattern, p), nocase) !== 0) continue;
    }
    ok = true;
  }

  return ok === not ? null : p + 1;
}

/**
 * The `rb_enc_toupper` comparison `bracket` and `fnmatch_helper` share
 * (`vendor/ruby/v3.3.11/dir.c:281-297,383-386`).
 */
function compareChar(a: string, b: string, nocase: number): number {
  const x = nocase ? a.toUpperCase() : a;
  const y = nocase ? b.toUpperCase() : b;
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * `fnmatch_helper` (`vendor/ruby/v3.3.11/dir.c:317`), which matches one path element
 * under `FNM_PATHNAME` and the whole string without it. The cursors it
 * advances through `*pcur` / `*scur` are the returned pair; `unescape` / `isEndP`
 * / `isEndS` / `ret` are its `UNESCAPE` / `ISEND` / `RETURN` macros
 * (`dir.c:311-314`) and `failed:` its `goto failed` (`dir.c:396`).
 */
function fnmatchHelper(
  pcur: number,
  pattern: string,
  scur: number,
  string: string,
  flags: number,
): { matched: boolean; p: number; s: number } {
  const period = !(flags & File.FNM_DOTMATCH);
  const pathname = flags & File.FNM_PATHNAME;
  const escape = !(flags & File.FNM_NOESCAPE);
  const nocase = flags & File.FNM_CASEFOLD;

  let ptmp: number | null = null;
  let stmp: number | null = null;

  let p = pcur;
  let s = scur;

  const unescape = (i: number): number => (escape && pattern[i] === "\\" ? i + 1 : i);
  const isEndP = (i: number): boolean => i >= pattern.length || (!!pathname && pattern[i] === "/");
  const isEndS = (i: number): boolean => i >= string.length || (!!pathname && string[i] === "/");
  const ret = (matched: boolean) => ({ matched, p, s });

  if (period && string[s] === "." && pattern[unescape(p)] !== ".") return ret(false);

  for (;;) {
    failed: {
      switch (pattern[p]) {
        case "*":
          do {
            p++;
          } while (pattern[p] === "*");
          if (isEndP(unescape(p))) {
            p = unescape(p);
            return ret(true);
          }
          if (isEndS(s)) return ret(false);
          ptmp = p;
          stmp = s;
          continue;

        case "?":
          if (isEndS(s)) return ret(false);
          p++;
          s = inc(string, s);
          continue;

        case "[": {
          if (isEndS(s)) return ret(false);
          const t = bracket(p + 1, pattern, s, string, flags);
          if (t !== null) {
            p = t;
            s = inc(string, s);
            continue;
          }
          break failed;
        }
      }

      p = unescape(p);
      if (isEndS(s)) return ret(isEndP(p));
      if (isEndP(p)) break failed;
      if (charAt(pattern, p) === charAt(string, s)) {
        p = inc(pattern, p);
        s = inc(string, s);
        continue;
      }
      if (!nocase) break failed;
      if (compareChar(charAt(pattern, p), charAt(string, s), nocase) !== 0) break failed;
      p = inc(pattern, p);
      s = inc(string, s);
      continue;
    }

    if (ptmp !== null && stmp !== null) {
      p = ptmp;
      stmp = inc(string, stmp);
      s = stmp;
      continue;
    }
    return ret(false);
  }
}

/**
 * `fnmatch` (`vendor/ruby/v3.3.11/dir.c:411`) — the `FNM_PATHNAME` element walk with
 * its `**` + `/` backtrack, falling through to a single `fnmatch_helper` without.
 */
function fnmatch(pattern: string, string: string, flags: number): boolean {
  let p = 0;
  let s = 0;
  const period = !(flags & File.FNM_DOTMATCH);
  const pathname = flags & File.FNM_PATHNAME;

  let ptmp: number | null = null;
  let stmp: number | null = null;

  if (pathname) {
    for (;;) {
      if (pattern.startsWith("**/", p)) {
        do {
          p += 3;
        } while (pattern.startsWith("**/", p));
        ptmp = p;
        stmp = s;
      }
      const r = fnmatchHelper(p, pattern, s, string, flags);
      p = r.p;
      s = r.s;
      if (r.matched) {
        while (s < string.length && string[s] !== "/") s++;
        if (p < pattern.length && s < string.length) {
          p++;
          s++;
          continue;
        }
        if (p >= pattern.length && s >= string.length) return true;
      }
      if (ptmp !== null && stmp !== null && !(period && string[stmp] === ".")) {
        while (stmp < string.length && string[stmp] !== "/") stmp++;
        if (stmp < string.length) {
          p = ptmp;
          stmp++;
          s = stmp;
          continue;
        }
      }
      return false;
    }
  } else {
    return fnmatchHelper(p, pattern, s, string, flags).matched;
  }
}

/**
 * `ruby_brace_expand` (`vendor/ruby/v3.3.11/dir.c:3019`), which calls back once per
 * `{a,b}` alternative and stops at the first non-zero status — for
 * `fnmatch_brace` (`dir.c:3430`), the first alternative that matches.
 */
function rubyBraceExpand(str: string, flags: number, func: (s: string) => boolean): boolean {
  const escape = !(flags & File.FNM_NOESCAPE);
  let p = 0;
  let lbrace = -1;
  let rbrace = -1;
  let nest = 0;

  while (p < str.length) {
    if (str[p] === "{" && nest++ === 0) lbrace = p;
    if (str[p] === "}" && lbrace >= 0 && --nest === 0) {
      rbrace = p;
      break;
    }
    if (str[p] === "\\" && escape) {
      if (++p >= str.length) break;
    }
    p++;
  }

  if (lbrace >= 0 && rbrace >= 0) {
    const prefix = str.slice(0, lbrace);
    let status = false;
    p = lbrace;
    while (p < rbrace) {
      const t = ++p;
      nest = 0;
      while (p < rbrace && !(str[p] === "," && nest === 0)) {
        if (str[p] === "{") nest++;
        if (str[p] === "}") nest--;
        if (str[p] === "\\" && escape) {
          if (++p === rbrace) break;
        }
        p++;
      }
      status = rubyBraceExpand(prefix + str.slice(t, p) + str.slice(rbrace + 1), flags, func);
      if (status) break;
    }
    return status;
  } else if (lbrace < 0 && rbrace < 0) {
    return func(str);
  }
  return false;
}
