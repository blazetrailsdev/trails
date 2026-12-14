import { expect } from "vitest";
import {
  Dir,
  File,
  FileUtils,
  LOAD_PATH,
  LOADED_FEATURES,
  TopLevel,
} from "@blazetrails/ruby-compat";
import { autoloadGet } from "../../lib/core-ext/kernel.js";
import { Cref } from "../../lib/cref.js";
import { Loader } from "../../lib/loader.js";
import { Registry } from "../../lib/registry.js";

export const get = (mod: object, cname: string) =>
  autoloadGet(new Cref(mod, cname)) as Promise<never>;

declare global {
  var $get: ((cname: string, mod?: object) => Promise<never>) | undefined;
}

export interface Constants {
  [cname: string]: Constants;
}

export async function newLoader({
  dirs = [],
  namespace = Object,
  enableReloading = true,
  setup = true,
}: {
  dirs?: string | string[];
  namespace?: object;
  enableReloading?: boolean;
  setup?: boolean;
} = {}): Promise<Loader> {
  const loader = new Loader();
  for (const dir of [dirs].flat()) await loader.pushDir(dir, { namespace });
  if (enableReloading) loader.enableReloading();
  if (setup) await loader.setup();
  return loader;
}

export function assertAbspath(expected: string, actual: unknown): void {
  expect(actual).toEqual(File.expandPath(expected));
}

export function isRequired(...files: [string, string?][]): boolean {
  return files.every(([file]) => LOADED_FEATURES.includes(File.expandPath(file)));
}

const topLevelConstants = new Set(Object.keys(TopLevel));

export async function resetConstants(): Promise<void> {
  for (const loader of Registry.loaders) {
    await loader.__unload();
  }
  for (const cname of Object.keys(TopLevel)) {
    if (!topLevelConstants.has(cname)) delete (TopLevel as Record<string, unknown>)[cname];
  }
}

function resetRegistry(): void {
  Registry.loaders.clear();
  Registry.loadersByPackageFile = {};
  Registry.autoloads.clear();
  Registry.inceptions.clear();
}

function resetExplicitNamespace(): void {
  Registry.explicitNamespaces.clear();
}

export async function teardown(): Promise<void> {
  await resetConstants();
  resetRegistry();
  resetExplicitNamespace();
}

export async function withFiles(
  files: [string, string?][],
  block: (cwd: string) => unknown,
): Promise<void> {
  const pwd = Dir.pwd();
  const tmp = Dir.mktmpdir("zeitwerk");
  Dir.chdir(tmp);
  globalThis.$get = (cname, mod = Object) => get(mod, cname);
  try {
    for (const [fname, contents] of files) {
      FileUtils.mkdirP(File.dirname(fname));
      File.write(fname, contents ?? "");
    }
    await block(Dir.pwd());
  } finally {
    globalThis.$get = undefined;
    Dir.chdir(pwd);
    FileUtils.rmRf(tmp);
  }
}

export async function withLoadPath(
  dirs: string | readonly string[],
  block: () => unknown,
): Promise<void> {
  const expanded = [dirs].flat().map((dir) => File.expandPath(dir));
  for (const dir of expanded) LOAD_PATH.push(dir);
  try {
    await block();
  } finally {
    for (const dir of expanded) LOAD_PATH.splice(LOAD_PATH.indexOf(dir), 1);
  }
}

export async function withSetup(
  loader: Loader,
  files: [string, string?][],
  { dirs, namespace = Object }: { dirs?: string[]; namespace?: object },
  block: (cwd: string) => unknown,
): Promise<void> {
  await withFiles(files, async (cwd) => {
    const roots = dirs ?? [...new Set(files.map(([file]) => /^(rd\d+)\//.exec(file)?.[1] ?? "."))];
    for (const dir of roots) await loader.pushDir(dir, { namespace });

    for (const [file] of files) {
      const ignored = /^(ignored|.+\/ignored)\//.exec(file);
      if (File.basename(file) === "ignored.ts") loader.ignore(file);
      else if (ignored != null) loader.ignore(ignored[1]);

      const segments = file.split("/");
      const collapsed = segments.flatMap((segment, i) =>
        segment === "collapsed" ? [segments.slice(0, i + 1).join("/")] : [],
      );
      if (collapsed.length !== 0) loader.collapse(collapsed);
    }

    await loader.setup();
    await block(cwd);
  });
}
