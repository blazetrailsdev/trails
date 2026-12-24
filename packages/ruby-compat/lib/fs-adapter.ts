/**
 * The byte string a backend answers when no encoding is asked for — Ruby's
 * `File.binread` (`vendor/ruby/v3.3.11/file.c:6222` `rb_io_s_binread`), which is an
 * ASCII-8BIT String. Node's `Buffer` is one such container and is what the
 * Node backend below hands over, but naming `Buffer` here would put an ambient
 * Node global in the leaf's type surface, so the contract names the structural
 * shape callers actually use: the bytes, and the `toString(encoding)` that
 * turns them back into a String.
 *
 * @noRailsEquivalent PERMANENT — the byte half of Ruby core `String`, which
 * Rails calls without defining.
 */
export type Bytes = Uint8Array & { toString(encoding?: string): string };

export interface FsStatResult {
  isDirectory(): boolean;
  isFile(): boolean;
  isSymbolicLink?(): boolean;
  isCharacterDevice?(): boolean;
  isBlockDevice?(): boolean;
  isSocket?(): boolean;
  isFIFO?(): boolean;
  /**
   * Ruby's `File::Stat#executable?` (`vendor/ruby/v3.3.11/file.c:2244`
   * `rb_stat_executable_p`), which is `eaccess(X_OK)` on the named file. Every
   * Ruby `File::Stat` answers it, so every backend must: node's `fs.Stats`
   * carries no such predicate and the node backend derives it from `mode`.
   */
  isExecutable(): boolean;
  /**
   * Ruby's `File::Stat#readable?` (`rb_stat_r`, `vendor/ruby/v3.3.11/file.c:5830-5849`):
   * true for root, else the owner, group or other read bit that applies to the
   * effective uid and gid.
   */
  isReadable(): boolean;
  size: number;
  atime: Date;
  mtime: Date;
  mode: number;
  dev?: number;
  ino?: number;
  blksize?: number;
  uid: number;
  gid: number;
}

export interface FsDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

export interface FsConstants {
  O_RDONLY: number;
  O_WRONLY: number;
  O_RDWR: number;
  O_APPEND: number;
  O_CREAT: number;
  O_EXCL: number;
  O_TRUNC: number;
}

export interface FsAdapter {
  constants: FsConstants;
  readFileSync(path: string, encoding: "utf-8" | "utf8" | "latin1"): string;
  readFileSync(path: string): Bytes;
  writeFileSync(
    path: string,
    content: string | Uint8Array,
    options?: { mode?: number; flag?: string } | string,
  ): void;
  existsSync(path: string): boolean;
  mkdirSync(path: string, options?: { recursive?: boolean }): void;
  appendFileSync(path: string, content: string): void;
  unlinkSync(path: string): void;
  readdirSync(path: string): string[];
  readdirSync(path: string, options: { withFileTypes: true }): FsDirent[];
  rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  rmdirSync(path: string): void;
  renameSync(src: string, dest: string): void;
  flockSync?(fd: number, operation: "ex" | "exnb" | "un"): boolean | void;
  flock?(fd: number, operation: "ex" | "exnb" | "un"): Promise<boolean | void>;
  statSync(path: string): FsStatResult;
  fstatSync?(fd: number): FsStatResult;
  lstatSync(path: string): FsStatResult;
  chmodSync?(path: string, mode: number): void;
  utimesSync?(path: string, atime: Date, mtime: Date): void;
  chownSync?(path: string, uid: number, gid: number): void;
  lchmodSync?(path: string, mode: number): void;
  lchownSync?(path: string, uid: number, gid: number): void;
  readlinkSync?(path: string): string;
  symlinkSync?(target: string, path: string): void;
  realpathSync?(path: string): string;
  accessSync?(path: string, mode: number): void;
  openSync(path: string, flags: string | number, mode?: number): number;
  openAsync(path: string, flags: string | number, mode?: number): Promise<number>;
  readSync(
    fd: number,
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null,
  ): number;
  readAsync(
    fd: number,
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null,
  ): Promise<number>;
  writeSync(
    fd: number,
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null,
  ): number;
  writeAsync(
    fd: number,
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null,
  ): Promise<number>;
  /** @noRailsEquivalent PERMANENT */
  ftruncate?(fd: number, len: number): Promise<void>;
  closeSync(fd: number): void;
  copyFileSync(src: string, dest: string): void;
  cwd(): string;
  exists(path: string): Promise<boolean>;
  accessAsync?(path: string, mode: number): Promise<void>;
  stat?(path: string): Promise<FsStatResult>;
  lstat?(path: string): Promise<FsStatResult>;
  mkdtempSync?(prefix: string): string;
  readFile(path: string, encoding: "utf-8" | "utf8"): Promise<string>;
  readFile(path: string): Promise<Bytes>;
  writeFile?(
    path: string,
    content: string | Uint8Array,
    options?: { mode?: number; flag?: string },
  ): Promise<void>;
  appendFile(path: string, content: string): Promise<void>;
  unlink?(path: string): Promise<void>;
  rm?(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  rename?(src: string, dest: string): Promise<void>;
  mkdtemp?(prefix: string): Promise<string>;
  realpath?(path: string): Promise<string>;
  rmdir?(path: string): Promise<void>;
  readdir?(path: string): Promise<string[]>;
  mkdir?(path: string, options?: { recursive?: boolean; mode?: number }): Promise<void>;
  symlink?(target: string, path: string): Promise<void>;
  link?(existingPath: string, newPath: string): Promise<void>;
  chmod?(path: string, mode: number): Promise<void>;
  chown?(path: string, uid: number, gid: number): Promise<void>;
  lchown?(path: string, uid: number, gid: number): Promise<void>;
  utimes?(path: string, atime: Date, mtime: Date): Promise<void>;
  readlink?(path: string): Promise<string>;
  openHandle?(path: string, flags: string): Promise<FsFileHandle>;
}

/** @noRailsEquivalent PERMANENT */
export interface FsFileHandle {
  read(
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null,
  ): Promise<{ bytesRead: number }>;
  stat(): Promise<FsStatResult>;
  close(): Promise<void>;
}

export interface PathAdapter {
  join(...parts: string[]): string;
  dirname(p: string): string;
  basename(p: string): string;
  resolve(...parts: string[]): string;
  extname(p: string): string;
  isAbsolute?(p: string): boolean;
  relative?(from: string, to: string): string;
  pathToFileURL?(p: string): URL;
  fileURLToPath?(url: string): string;
  sep: string;
}

interface FsRegistration {
  fs: FsAdapter;
  path: PathAdapter;
}

const registry = new Map<string, FsRegistration>();
let currentAdapterName: string | null = null;
let resolved: FsRegistration | null = null;

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerFsAdapter(name: string, fs: FsAdapter, path: PathAdapter): void {
  registry.set(name, { fs, path });
  if (name === currentAdapterName) resolved = null;
}

let nodeAttempted = false;

interface FlockableFs {
  openSync(path: string, flags: string | number, mode?: number): number;
  closeSync(fd: number): void;
  unlinkSync(path: string): void;
}

const LOCK_RETRY_MS = 5;
let sleepBuffer: Int32Array | null = null;

const flockPaths = new Map<number, string>();
const flockHeld = new Map<number, string>();

interface FlockableAsyncFs {
  writeFile(path: string, content: string, options: { flag: string }): Promise<void>;
  unlink(path: string): Promise<void>;
}

function withFlock<T extends FlockableFs>(
  nodeFs: T,
  nodeAsyncFs: FlockableAsyncFs,
): Partial<FsAdapter> {
  const flock = async (fd: number, operation: "ex" | "exnb" | "un"): Promise<boolean | void> => {
    if (operation === "un") {
      const lockPath = flockHeld.get(fd);
      if (lockPath == null) return;
      flockHeld.delete(fd);
      await nodeAsyncFs.unlink(lockPath).catch(() => undefined);
      return;
    }

    const path = flockPaths.get(fd);
    if (path == null) return;
    const lockPath = `${path}.lock`;
    for (;;) {
      try {
        await nodeAsyncFs.writeFile(lockPath, "", { flag: "wx" });
        flockHeld.set(fd, lockPath);
        return true;
      } catch (error) {
        if ((error as { code?: string }).code !== "EEXIST") throw error;
        if (operation === "exnb") return false;
        await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
      }
    }
  };

  const flockSync = (fd: number, operation: "ex" | "exnb" | "un"): boolean | void => {
    if (operation === "un") {
      const lockPath = flockHeld.get(fd);
      if (lockPath == null) return;
      flockHeld.delete(fd);
      try {
        nodeFs.unlinkSync(lockPath);
      } catch {
        return;
      }
      return;
    }

    const path = flockPaths.get(fd);
    if (path == null) return;
    const lockPath = `${path}.lock`;
    for (;;) {
      try {
        nodeFs.closeSync(nodeFs.openSync(lockPath, "wx"));
        flockHeld.set(fd, lockPath);
        return true;
      } catch (error) {
        if ((error as { code?: string }).code !== "EEXIST") throw error;
        if (operation === "exnb") return false;
        try {
          sleepBuffer ??= new Int32Array(new SharedArrayBuffer(4));
          if (Atomics.wait(sleepBuffer, 0, 0, LOCK_RETRY_MS) !== "timed-out") continue;
        } catch {
          const until = Date.now() + LOCK_RETRY_MS;
          while (Date.now() < until) continue;
        }
      }
    }
  };

  return {
    openSync: (path: string, flags: string | number, mode?: number) => {
      const fd = nodeFs.openSync(path, flags, mode);
      flockPaths.set(fd, path);
      return fd;
    },
    closeSync: (fd: number) => {
      if (flockHeld.has(fd)) flockSync(fd, "un");
      flockPaths.delete(fd);
      nodeFs.closeSync(fd);
    },
    flockSync,
    flock,
  };
}

/** @noRailsEquivalent PERMANENT */
interface NodeProcess {
  versions?: { node?: string };
  cwd(): string;
  geteuid?(): number;
  getgid?(): number;
  getegid?(): number;
  getgroups?(): number[];
}

function nodeProcess(): NodeProcess | undefined {
  return (globalThis as { process?: NodeProcess }).process;
}

/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function syncBuiltinLoader(): ((id: string) => unknown) | null {
  const proc = (globalThis as { process?: { getBuiltinModule?(id: string): unknown } }).process;
  const getBuiltinModule = proc?.getBuiltinModule;
  if (typeof getBuiltinModule !== "function") return null;
  return (id) => getBuiltinModule.call(proc, id);
}

const NODE_SYNC_VERBS = [
  "readFileSync",
  "writeFileSync",
  "existsSync",
  "mkdirSync",
  "appendFileSync",
  "unlinkSync",
  "readdirSync",
  "rmSync",
  "rmdirSync",
  "renameSync",
  "statSync",
  "fstatSync",
  "lstatSync",
  "chmodSync",
  "utimesSync",
  "chownSync",
  "lchmodSync",
  "lchownSync",
  "readlinkSync",
  "symlinkSync",
  "realpathSync",
  "accessSync",
  "openSync",
  "readSync",
  "writeSync",
  "closeSync",
  "copyFileSync",
  "mkdtempSync",
] as const satisfies readonly (keyof FsAdapter)[];

type NodeSyncFs = Pick<FsAdapter, (typeof NODE_SYNC_VERBS)[number]>;

function tryAutoRegisterNode(): boolean {
  if (registry.has("node")) return true;
  if (nodeAttempted) return false;
  nodeAttempted = true;
  try {
    const proc = nodeProcess();
    if (proc === undefined || !proc.versions?.node) {
      return false;
    }
    const req = syncBuiltinLoader();
    if (!req) return false;
    const nodeFs = req("node:fs") as NodeSyncFs & Pick<FsAdapter, "constants">;
    const syncFs = Object.fromEntries(
      NODE_SYNC_VERBS.map((verb) => [verb, nodeFs[verb]]),
    ) as NodeSyncFs;
    const fsPromises = req("node:fs/promises") as {
      access(p: string, mode?: number): Promise<void>;
      open(p: string, flags: string): Promise<FsFileHandle>;
      stat(p: string): Promise<FsStatResult>;
      lstat(p: string): Promise<FsStatResult>;
      readFile(p: string, enc?: string): Promise<Bytes | string>;
      writeFile(p: string, c: string | Uint8Array, opts?: unknown): Promise<void>;
      appendFile(p: string, c: string): Promise<void>;
      unlink(p: string): Promise<void>;
      rm(p: string, opts?: { recursive?: boolean; force?: boolean }): Promise<void>;
      rename(src: string, dest: string): Promise<void>;
      mkdtemp(prefix: string): Promise<string>;
      realpath(path: string): Promise<string>;
      rmdir(path: string): Promise<void>;
      readdir(path: string): Promise<string[]>;
      mkdir(
        path: string,
        opts?: { recursive?: boolean; mode?: number },
      ): Promise<string | undefined>;
      symlink(target: string, path: string): Promise<void>;
      link(existingPath: string, newPath: string): Promise<void>;
      chmod(path: string, mode: number): Promise<void>;
      chown(path: string, uid: number, gid: number): Promise<void>;
      lchown(path: string, uid: number, gid: number): Promise<void>;
      utimes(path: string, atime: Date, mtime: Date): Promise<void>;
      readlink(path: string): Promise<string>;
    };
    const nodeCallbackFs = nodeFs as unknown as {
      open(
        p: string,
        flags: string | number,
        mode: number | undefined,
        cb: (error: Error | null, fd: number) => void,
      ): void;
      read(
        fd: number,
        buffer: Uint8Array,
        offset: number,
        length: number,
        position: number | null,
        cb: (error: Error | null, bytesRead: number) => void,
      ): void;
      write(
        fd: number,
        buffer: Uint8Array,
        offset: number,
        length: number,
        position: number | null,
        cb: (error: Error | null, written: number) => void,
      ): void;
      ftruncate(fd: number, len: number, cb: (error: Error | null) => void): void;
    };
    const isWorkerd =
      (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ===
      "Cloudflare-Workers";
    const withExecutable = (stat: FsStatResult, p?: string): FsStatResult => {
      if (isWorkerd && p !== undefined && nodePath.resolve(p) === "/tmp") stat.mode |= 0o1111;
      return Object.assign(stat, {
        isExecutable: () => (stat.mode & 0o111) !== 0,
        isReadable: () => {
          if (proc.geteuid?.() === 0) return true;
          if (stat.uid === proc.geteuid?.()) return (stat.mode & 0o400) !== 0;
          if (
            stat.gid === proc.getgid?.() ||
            stat.gid === proc.getegid?.() ||
            proc.getgroups?.().includes(stat.gid)
          ) {
            return (stat.mode & 0o040) !== 0;
          }
          return (stat.mode & 0o004) !== 0;
        },
        mtime: new Date(Math.trunc((stat as FsStatResult & { mtimeMs: number }).mtimeMs)),
      });
    };
    const fs: FsAdapter = Object.assign(syncFs, {
      constants: nodeFs.constants,
      statSync: (p: string) => withExecutable(nodeFs.statSync(p), p),
      fstatSync: (fd: number) => withExecutable(nodeFs.fstatSync!(fd)),
      lstatSync: (p: string) => withExecutable(nodeFs.lstatSync(p), p),
      cwd: () => proc.cwd(),
      openAsync: (p: string, flags: string | number, mode?: number) =>
        new Promise<number>((resolve, reject) => {
          nodeCallbackFs.open(p, flags, mode, (error, fd) => {
            if (error) return reject(error);
            flockPaths.set(fd, p);
            resolve(fd);
          });
        }),
      writeAsync: (
        fd: number,
        buffer: Uint8Array,
        offset: number,
        length: number,
        position: number | null,
      ) =>
        new Promise<number>((resolve, reject) => {
          nodeCallbackFs.write(fd, buffer, offset, length, position, (error, written) => {
            if (error) reject(error);
            else resolve(written);
          });
        }),
      readAsync: (
        fd: number,
        buffer: Uint8Array,
        offset: number,
        length: number,
        position: number | null,
      ) =>
        new Promise<number>((resolve, reject) => {
          nodeCallbackFs.read(fd, buffer, offset, length, position, (error, bytesRead) => {
            if (error) reject(error);
            else resolve(bytesRead);
          });
        }),
      ftruncate: (fd: number, len: number) =>
        new Promise<void>((resolve, reject) => {
          nodeCallbackFs.ftruncate(fd, len, (error) => (error ? reject(error) : resolve()));
        }),
      exists: (p: string) =>
        fsPromises.access(p).then(
          () => true,
          (error: unknown) => {
            if (typeof (error as { code?: unknown }).code === "string") return false;
            throw error;
          },
        ),
      accessAsync: (p: string, mode: number) => fsPromises.access(p, mode),
      openHandle: (p: string, flags: string) => fsPromises.open(p, flags),
      stat: (p: string) => fsPromises.stat(p).then((stat) => withExecutable(stat, p)),
      lstat: (p: string) => fsPromises.lstat(p).then((stat) => withExecutable(stat, p)),
      readFile: (p: string, enc?: string) =>
        enc ? fsPromises.readFile(p, enc) : fsPromises.readFile(p),
      writeFile: (p: string, c: string | Uint8Array, opts?: { mode?: number; flag?: string }) =>
        fsPromises.writeFile(p, c, opts),
      appendFile: (p: string, c: string) => fsPromises.appendFile(p, c),
      unlink: (p: string) => fsPromises.unlink(p),
      rm: (p: string, opts?: { recursive?: boolean; force?: boolean }) => fsPromises.rm(p, opts),
      rename: (src: string, dest: string) => fsPromises.rename(src, dest),
      mkdtemp: (prefix: string) => fsPromises.mkdtemp(prefix),
      realpath: (p: string) => fsPromises.realpath(p),
      rmdir: (p: string) => fsPromises.rmdir(p),
      readdir: (p: string) => fsPromises.readdir(p),
      mkdir: (p: string, opts?: { recursive?: boolean; mode?: number }) =>
        fsPromises.mkdir(p, opts).then(() => undefined),
      symlink: (target: string, p: string) => fsPromises.symlink(target, p),
      link: (existingPath: string, newPath: string) => fsPromises.link(existingPath, newPath),
      chmod: (p: string, mode: number) => fsPromises.chmod(p, mode),
      chown: (p: string, uid: number, gid: number) => fsPromises.chown(p, uid, gid),
      lchown: (p: string, uid: number, gid: number) => fsPromises.lchown(p, uid, gid),
      utimes: (p: string, atime: Date, mtime: Date) => fsPromises.utimes(p, atime, mtime),
      readlink: (p: string) => fsPromises.readlink(p),
      ...withFlock(nodeFs as unknown as FlockableFs, fsPromises),
    }) as FsAdapter;
    const nodePath = req("node:path") as Required<
      Omit<PathAdapter, "pathToFileURL" | "fileURLToPath">
    >;
    const nodeUrl = req("node:url") as {
      pathToFileURL(p: string): URL;
      fileURLToPath(url: string): string;
    };
    const path: PathAdapter = {
      join: (...parts) => nodePath.join(...parts),
      dirname: (p) => nodePath.dirname(p),
      basename: (p) => nodePath.basename(p),
      resolve: (...parts) => nodePath.resolve(...parts),
      extname: (p) => nodePath.extname(p),
      isAbsolute: (p) => nodePath.isAbsolute(p),
      relative: (from, to) => nodePath.relative(from, to),
      pathToFileURL: (p) => nodeUrl.pathToFileURL(p),
      fileURLToPath: (url) => (url.startsWith("file:") ? nodeUrl.fileURLToPath(url) : url),
      sep: nodePath.sep,
    };
    registry.set("node", { fs, path });
    return true;
  } catch {
    return false;
  }
}

function resolve(): FsRegistration {
  if (resolved) return resolved;

  const name = currentAdapterName;
  if (name) {
    const reg = registry.get(name);
    if (!reg) throw new Error(`Filesystem adapter "${name}" is not registered.`);
    resolved = reg;
    return reg;
  }

  if (tryAutoRegisterNode()) {
    resolved = registry.get("node")!;
    return resolved;
  }

  throw new Error(
    "No filesystem adapter configured. Node's filesystem could not be loaded automatically; call registerFsAdapter(name, fs, path) and set fsAdapterConfig.adapter to that name.",
  );
}

/**
 * @nativeForm none
 * @noRailsEquivalent CONVERGEABLE retire-getfs-and-getpath-public-exports
 */
export function getFs(): FsAdapter {
  return resolve().fs;
}

/**
 * @nativeForm none
 * @noRailsEquivalent CONVERGEABLE retire-getfs-and-getpath-public-exports
 */
export function getPath(): PathAdapter {
  return resolve().path;
}

/** @noRailsEquivalent PERMANENT */
export const fsAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    return currentAdapterName;
  },
  /** @noRailsEquivalent PERMANENT */
  set adapter(name: string | null) {
    currentAdapterName = name;
    resolved = null;
  },
};
