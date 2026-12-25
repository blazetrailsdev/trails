import ts from "typescript-5";
import { registerCompiledFiles } from "@blazetrails/ruby-compat/load";
import type { VirtualFs } from "./vfs.ts";

export type Starter = {
  packages: Record<string, string>;
  modules: Record<string, string>;
  views: Record<string, string>;
};

const LOCALE = /\/config\/locales\/(?:.*\/)?(?:[^/]*\.)?([^/.]+)\.js$/;

export function seatEngines(
  vfs: VirtualFs,
  { modules, views }: Starter,
  availableLocales: () => string | string[] | null | undefined,
  load: (url: string) => Promise<unknown> = (url) => import(url),
): void {
  for (const [path, source] of Object.entries(views)) vfs.write(path, source, false);
  const compiled: Record<string, () => Promise<unknown>> = {};
  for (const [path, url] of Object.entries(modules)) {
    vfs.write(path, "", false);
    const locale = LOCALE.exec(path)?.[1];
    compiled[path] = async () => {
      const available = [availableLocales() ?? []].flat();
      const skipped = locale !== undefined && available.length > 0 && !available.includes(locale);
      return skipped ? {} : load(url);
    };
  }
  registerCompiledFiles("/", compiled);
}

const pathname = (url: string, base = "http://localhost") => new URL(url, base).pathname;

const paths = new WeakMap<Starter, Map<string, string>>();

export function enginePath(starter: Starter, url: string | undefined): string | null {
  if (url === undefined) return null;
  if (!paths.has(starter)) {
    const entries = Object.entries(starter.modules);
    paths.set(starter, new Map(entries.map(([path, at]) => [pathname(at), path])));
  }
  return paths.get(starter)!.get(pathname(url)) ?? null;
}

export async function engineModule(
  starter: Starter,
  path: string,
  moduleBase: string,
  generationOf: ((path: string) => number | undefined) | null,
): Promise<string | null> {
  if (!Object.hasOwn(starter.modules, path)) return null;
  const url = new URL(starter.modules[path], location.href).href;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`could not fetch ${url}: ${response.status}`);
  let source = await response.text();
  const { importedFiles } = ts.preProcessFile(source, true, false);
  for (const { fileName: spec, pos } of importedFiles.toSorted((a, b) => b.pos - a.pos)) {
    if (!/^[./]/.test(spec)) continue;
    const target = new URL(spec, url).href;
    const imported = enginePath(starter, target);
    const generation = imported === null ? undefined : generationOf?.(imported);
    const at =
      generation === undefined
        ? target
        : `${moduleBase}${imported!.slice(1)}?zeitwerk=${generation}`;
    source = `${source.slice(0, pos + 1)}${at}${source.slice(pos + 1 + spec.length)}`;
  }
  return source;
}
