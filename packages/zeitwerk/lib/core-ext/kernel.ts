import { Kernel } from "@blazetrails/ruby-compat/include";
import { File } from "@blazetrails/ruby-compat/file";
import {
  LOADED_FEATURES,
  compiledFileEvaluation,
  compiledFilesIn,
  loadImport,
  setFileEvaluation,
} from "@blazetrails/ruby-compat/load";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { getAsyncContext, type AsyncContext } from "@blazetrails/ruby-compat/async-context-adapter";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { env, getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Error as ZeitwerkError } from "../error.js";
import type { Cref } from "../cref.js";
import type { Loader } from "../loader.js";
import { Registry } from "../registry.js";

/** @noRailsEquivalent PERMANENT */
const _requiring = new Map<string, { cpath: string; load: Promise<void> }>();

/** @noRailsEquivalent PERMANENT */
let _heldConstants: AsyncContext<string[]> | null = null;

/** @noRailsEquivalent PERMANENT */
let _resolveHookInstalled = false;

/** @noRailsEquivalent PERMANENT */
const _imports = new Map<string, Set<string>>();

/** @noRailsEquivalent PERMANENT */
let _recordsImports = false;

/** @noRailsEquivalent PERMANENT */
export const _generations = new Map<string, number>();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export async function _installResolveHook(loader: Loader): Promise<void> {
  if (loader.invalidator !== null) {
    return loader.invalidator((path) => _reloadingLoader(path) === loader);
  }
  _registerResolveHook();
}

/** @noRailsEquivalent PERMANENT */
function _registerResolveHook(): void {
  if (_resolveHookInstalled) return;

  const adapter = getProcessAdapter();
  if (adapter.registerGenerationalLoader === undefined) {
    throw new NotImplementedError(
      "registerGenerationalLoader() function is unimplemented on this machine",
    );
  }
  adapter.registerGenerationalLoader((path, importer) => {
    if (_recordsImports && importer !== undefined && !_isDependency(path)) {
      let imports = _imports.get(importer);
      if (imports === undefined) _imports.set(importer, (imports = new Set()));
      imports.add(path);
    }
    return _generationOf(path);
  });
  _resolveHookInstalled = true;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _recordImports(loader: Loader): void {
  if (loader.imports !== null || loader.invalidator !== null) return;
  if (Object.keys(loader.autoloads).length === 0) return;
  try {
    _registerResolveHook();
    _recordsImports = true;
  } catch (error) {
    if (!(error instanceof NotImplementedError)) throw error;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export async function _keepImportedFiles(loader: Loader): Promise<void> {
  if (loader.invalidator !== null || _imports.size === 0) return;
  const fs = getFs();
  const queue = await Promise.all(
    LOADED_FEATURES.map((file) => fs.realpath!(file).catch(() => file)),
  );
  const seen = new Set(queue);
  let path: string | undefined;
  while ((path = queue.shift()) !== undefined) {
    const generation = _generationOf(path);
    const importer = generation === undefined ? path : `${path}?zeitwerk=${generation}`;
    for (const imported of _imports.get(importer) ?? []) {
      if (seen.has(imported)) continue;
      seen.add(imported);
      const file = _managedFile(loader, imported);
      if (file !== undefined && loader._loadedGenerations[file] === undefined) {
        const url = getPath().pathToFileURL!(imported);
        if (loader._generation !== 1) url.searchParams.set("zeitwerk", String(loader._generation));
        try {
          await loadImport(url.href, loader.importer);
        } catch {
          continue;
        }
        loader._loadedGenerations[file] = loader._generation;
      }
      queue.push(imported);
    }
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _forgetImports(loader: Loader): void {
  for (const importer of _imports.keys()) {
    if (_managedFile(loader, importer.replace(/\?.*$/u, "")) !== undefined) {
      _imports.delete(importer);
    }
  }
}

/** @noRailsEquivalent PERMANENT */
function _isDependency(path: string): boolean {
  const { sep } = getPath();
  if (!path.includes(`${sep}node_modules${sep}`)) return false;
  return ![...Registry.loaders].some((loader) => _managedFile(loader, path) !== undefined);
}

/** @noRailsEquivalent PERMANENT */
function _managedFile(loader: Loader, path: string): string | undefined {
  for (const [realRoot, rootDir] of Object.entries(loader._realRoots)) {
    if (!path.startsWith(`${realRoot}${getPath().sep}`)) continue;
    const file = rootDir + path.slice(realRoot.length);
    if (loader.isIgnores(file)) continue;
    if (!loader._fs.isJsExtension(path)) continue;
    const segments = path.slice(realRoot.length + 1).split(getPath().sep);
    if (segments.some((segment) => loader._fs.isHidden(segment))) continue;
    return file;
  }
  return undefined;
}

/** @noRailsEquivalent PERMANENT */
function _reloadingLoader(path: string): Loader | undefined {
  for (const loader of Registry.loaders) {
    if (loader._generation !== 1 && _managedFile(loader, path) !== undefined) return loader;
  }
  return undefined;
}

/** @noRailsEquivalent PERMANENT */
function _generationOf(path: string): number | undefined {
  const loader = _reloadingLoader(path);
  if (loader === undefined) return undefined;
  const generation = loader._loadedGenerations[_managedFile(loader, path)!] ?? loader._generation;
  return generation === 1 ? undefined : generation;
}

/** @noRailsEquivalent PERMANENT */
function _held(): AsyncContext<string[]> {
  return (_heldConstants ??= getAsyncContext().create<string[]>());
}

/** @noRailsEquivalent PERMANENT */
function _loadingConstant(cpath: string): Promise<void> | undefined {
  if (_held().getStore()?.includes(cpath)) return undefined;
  for (const requiring of _requiring.values()) {
    if (requiring.cpath === cpath) return requiring.load;
  }
  return undefined;
}

/** @noRailsEquivalent PERMANENT */
let _tableFallbackLogged = false;

/** @noRailsEquivalent PERMANENT */
function _tableFallback(loader: Loader, fname: string): void {
  const marked =
    ("__vitest_worker__" in globalThis ? env.TRAILS_AUTOLOAD_TABLE : undefined) ??
    (globalThis as Record<symbol, string | undefined>)[
      Symbol.for("@blazetrails/vite-plugin-trails:autoload-root")
    ];
  if (marked === undefined || loader.imports != null) return;
  const appRoot = File.expandPath(marked);
  const sep = getPath().sep;
  if (!fname.startsWith(appRoot.endsWith(sep) ? appRoot : `${appRoot}${sep}`)) return;
  if (fname.includes(`${sep}node_modules${sep}`)) return;
  if (compiledFilesIn(appRoot).length === 0) {
    throw new ZeitwerkError(
      `${fname} is autoloaded under @blazetrails/vite-plugin-trails, but no virtual:trails/autoload table was registered: import config/application or config/environment through Vite`,
    );
  }
  if (_tableFallbackLogged) return;
  _tableFallbackLogged = true;
  warn(`${fname} is missing from the virtual:trails/autoload table; importing it by URL`);
}

/** @noRailsEquivalent PERMANENT */
function _evaluation(fname: string): (() => Promise<unknown>) | undefined {
  const loader = Registry.autoloads.isRegistered(fname);
  const cref = loader?.autoloads[fname];
  if (loader == null || cref === undefined) return undefined;

  const generation = loader._loadedGenerations[fname] ?? loader._generation;
  const isCurrent = generation === 1 || loader.invalidator !== null;
  const thunk = isCurrent
    ? (compiledFileEvaluation(fname) ?? loader.imports?.[cref.path()])
    : undefined;
  if (thunk === undefined && isCurrent) _tableFallback(loader, fname);

  const url = getPath().pathToFileURL!(fname);
  if (!isCurrent) url.searchParams.set("zeitwerk", String(generation));
  return async () => {
    const exports = await (thunk !== undefined ? thunk() : loadImport(url.href, loader.importer));
    loader._loadedGenerations[fname] = generation;
    return exports;
  };
}

setFileEvaluation(_evaluation);

/** @noRailsEquivalent PERMANENT */
export async function autoloadGet(cref: Cref): Promise<unknown> {
  for (;;) {
    const cpath = cref.path();
    const loading = _loadingConstant(cpath);
    if (loading !== undefined) {
      await loading.catch(() => undefined);
      continue;
    }
    const autoloadPath = cref.isAutoload();
    if (autoloadPath == null || _requiring.has(autoloadPath)) break;
    const held = _held();
    const load = held.run([...(held.getStore() ?? []), cpath], async () => {
      await require(autoloadPath);
    });
    _requiring.set(autoloadPath, { cpath, load });
    try {
      await load;
    } finally {
      _requiring.delete(autoloadPath);
    }
    if (_loadingConstant(cpath) === undefined) break;
  }
  return cref.get();
}

declare module "@blazetrails/ruby-compat/include" {
  interface KernelModule {
    zeitwerkOriginalRequire?: KernelModule["require"];
  }
}

export const zeitwerkOriginalRequire = Kernel.require;
Kernel.zeitwerkOriginalRequire = zeitwerkOriginalRequire;

export async function require(path: string): Promise<boolean> {
  let loader = Registry.autoloads.isRegistered(path);
  if (loader != null) {
    if (/\.[jt]s$/.test(path)) {
      const required = await zeitwerkOriginalRequire(path);
      if (required) await loader.__onFileAutoloaded(path);
      return required;
    } else {
      await loader.__onDirAutoloaded(path);
      return true;
    }
  } else {
    const required = await zeitwerkOriginalRequire(path);
    if (required) {
      const abspath = LOADED_FEATURES.at(-1)!;
      if ((loader = Registry.autoloads.isRegistered(abspath)) != null) {
        await loader.__onFileAutoloaded(abspath);
      }
    }
    return required;
  }
}

Kernel.require = require;
