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
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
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
export const _generations = new Map<string, number>();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export async function _installResolveHook(loader: Loader): Promise<void> {
  if (loader.invalidator !== null) {
    return loader.invalidator((path) => _reloadingLoader(path) === loader);
  }
  if (_resolveHookInstalled) return;

  const adapter = getProcessAdapter();
  if (adapter.registerGenerationalLoader === undefined) {
    throw new NotImplementedError(
      "registerGenerationalLoader() function is unimplemented on this machine",
    );
  }
  _resolveHookInstalled = true;

  adapter.registerGenerationalLoader(_generationOf);
}

/** @noRailsEquivalent PERMANENT */
function _reloadingLoader(path: string): Loader | undefined {
  for (const loader of Registry.loaders) {
    if (loader._generation === 1) continue;
    for (const [realRoot, rootDir] of Object.entries(loader._realRoots)) {
      if (!path.startsWith(`${realRoot}${getPath().sep}`)) continue;
      if (loader.isIgnores(rootDir + path.slice(realRoot.length))) continue;
      if (!loader._fs.isJsExtension(path)) continue;
      const segments = path.slice(realRoot.length + 1).split(getPath().sep);
      if (segments.some((segment) => loader._fs.isHidden(segment))) continue;
      return loader;
    }
  }
  return undefined;
}

/** @noRailsEquivalent PERMANENT */
function _generationOf(path: string): number | undefined {
  const loader = _reloadingLoader(path);
  if (loader === undefined) return undefined;
  for (const [realRoot, rootDir] of Object.entries(loader._realRoots)) {
    if (!path.startsWith(`${realRoot}${getPath().sep}`)) continue;
    const file = rootDir + path.slice(realRoot.length);
    const loaded = loader._loadedGenerations[file];
    if (loaded !== undefined && LOADED_FEATURES.includes(file)) {
      return loaded === 1 ? undefined : loaded;
    }
  }
  return loader._generation;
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

  const isCurrent = loader._generation === 1 || loader.invalidator !== null;
  const thunk = isCurrent
    ? (compiledFileEvaluation(fname) ?? loader.imports?.[cref.path()])
    : undefined;
  if (thunk === undefined && isCurrent) _tableFallback(loader, fname);

  const url = getPath().pathToFileURL!(fname);
  if (!isCurrent) url.searchParams.set("zeitwerk", String(loader._generation));
  return () => {
    loader._loadedGenerations[fname] = loader._generation;
    return thunk !== undefined ? thunk() : loadImport(url.href, loader.importer);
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
