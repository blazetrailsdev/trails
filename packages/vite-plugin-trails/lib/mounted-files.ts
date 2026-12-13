import {
  fsAdapterConfig,
  getFs,
  getPath,
  registerFsAdapter,
  type FsAdapter,
  type FsDirent,
  type FsStatResult,
} from "@blazetrails/ruby-compat/fs-adapter";

const entries = new Map<string, Set<string> | null>();
const packages = new Map<string, { base: string; root: string }>();

/** @noRailsEquivalent PERMANENT */
export function mountApplication(dir: string | undefined, files: readonly string[]): void {
  if (entries.size === 0) mountAdapter();
  const path = getPath();
  const root = dir ?? getFs().cwd();
  if (!entries.get(root)) entries.set(root, new Set());
  for (const file of files) {
    const full = path.join(root, file.replace(/\/$/, ""));
    if (!entries.get(full)) entries.set(full, file.endsWith("/") ? new Set() : null);
    for (let child = full; child !== root; child = path.dirname(child)) {
      const parent = path.dirname(child);
      if (parent === child) break;
      if (!entries.get(parent)) entries.set(parent, new Set());
      entries.get(parent)!.add(path.basename(child));
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export function packageDirname(
  dir: string | undefined,
  root: string,
  rel: string,
  hasApp = false,
): string {
  mountApplication(dir, [`${root}/package.json`, hasApp ? `${rel}/app/` : `${rel}/`]);
  const base = dir ?? getFs().cwd();
  packages.set(getPath().join(base, root), { base, root });
  return getPath().join(base, rel);
}

/** @noRailsEquivalent PERMANENT */
function mountAdapter(): void {
  const base = getFs();
  const path = getPath();
  const find = (file: string) => entries.get(path.resolve(file));
  const stat = (children: Set<string> | null): FsStatResult => ({
    isDirectory: () => children !== null,
    isFile: () => children === null,
    isExecutable: () => children !== null,
    isReadable: () => true,
    size: 0,
    atime: new Date(0),
    mtime: new Date(0),
    mode: children === null ? 0o100444 : 0o40555,
    uid: 0,
    gid: 0,
  });
  const list = (file: string, children: Set<string>) => [
    ...new Set([...(base.existsSync(file) ? base.readdirSync(file) : []), ...children]),
  ];
  const statWith = (real: (file: string) => FsStatResult) => (file: string) => {
    const found = find(file);
    return found === undefined ? real(file) : stat(found);
  };
  const statSync = statWith((file) => base.statSync(file));
  const lstatSync = statWith((file) => base.lstatSync(file));
  const existsSync = (file: string) => find(file) !== undefined || base.existsSync(file);
  const realpathSync = (file: string) =>
    find(file) === undefined ? (base.realpathSync?.(file) ?? file) : path.resolve(file);
  function readdirSync(file: string): string[];
  function readdirSync(file: string, options: { withFileTypes: true }): FsDirent[];
  function readdirSync(file: string, options?: { withFileTypes: true }): string[] | FsDirent[] {
    const children = find(file);
    if (!children) return options ? base.readdirSync(file, options) : base.readdirSync(file);
    const names = list(file, children);
    if (!options) return names;
    return names.map((name) => {
      const found = statSync(path.join(file, name));
      return { name, isDirectory: () => found.isDirectory(), isFile: () => found.isFile() };
    });
  }
  const fs: FsAdapter = {
    ...base,
    existsSync,
    statSync,
    lstatSync,
    realpathSync,
    readdirSync,
    exists: async (file) => existsSync(file),
    stat: async (file) => statSync(file),
    lstat: async (file) => lstatSync(file),
    realpath: async (file) => realpathSync(file),
    readdir: async (file) => readdirSync(file),
  };
  const relative = (from: string, to: string) => {
    for (const [full, { base, root }] of packages) {
      if (from !== base || `${to}/`.startsWith(`${base}/`)) continue;
      if (`${to}/`.startsWith(`${full}/`)) return root + to.slice(full.length);
    }
    return path.relative!(from, to);
  };
  registerFsAdapter("trails-bundle", fs, { ...path, relative });
  fsAdapterConfig.adapter = "trails-bundle";
}
