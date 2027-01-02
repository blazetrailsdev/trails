import { registerCompiledFiles } from "@blazetrails/ruby-compat/load";
import { importSpecifiers } from "./modules.ts";
import type { VirtualFs } from "./vfs.ts";

export type Starter = {
  packages: Record<string, string>;
  modules: Record<string, string>;
  views: Record<string, string>;
  chunks: Record<string, string>;
};

const LOCALE_FILE = /\/config\/locales\/(?:.*\/)?([^/]+)\.js$/;
const LANGUAGES = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

function localesNamed(path: string): string[] {
  const names = LOCALE_FILE.exec(path)?.[1].split(".") ?? [];
  return names.filter((name) => {
    const [language] = name.split("-");
    return /^[a-z]{2,3}$/.test(language) && LANGUAGES.of(language) !== undefined;
  });
}

export function seatEngines(
  vfs: VirtualFs,
  { modules, views }: Starter,
  availableLocales: () => string | string[] | null | undefined,
  load: (url: string) => Promise<unknown> = (url) => import(new URL(url, location.href).href),
): void {
  for (const [path, source] of Object.entries(views)) vfs.write(path, source, false);
  const compiled: Record<string, () => Promise<unknown>> = {};
  for (const [path, url] of Object.entries(modules)) {
    vfs.write(path, "", false);
    const locales = localesNamed(path);
    compiled[path] = async () => {
      const available = [availableLocales() ?? []].flat();
      const skipped =
        available.length > 0 &&
        locales.length > 0 &&
        !locales.some((locale) => available.includes(locale));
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
    const entries = [starter.modules, starter.chunks].flatMap((files) => Object.entries(files));
    paths.set(starter, new Map(entries.map(([path, at]) => [pathname(at), path])));
  }
  return paths.get(starter)!.get(pathname(url)) ?? null;
}

const chunkOf = (starter: Starter, path: string) =>
  Object.hasOwn(starter.chunks, path) ? pathname(starter.chunks[path]) : null;

export async function engineModule(
  starter: Starter,
  path: string,
  moduleBase: string,
  search: string,
  generationOf: ((path: string) => number | undefined) | null,
): Promise<string | null> {
  if (!Object.hasOwn(starter.modules, path)) return null;
  const at = search.endsWith("&chunk") ? starter.chunks[path] : starter.modules[path];
  const url = new URL(at, location.href).href;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`could not fetch ${url}: ${response.status}`);
  let source = await response.text();
  for (const { spec, start, end } of importSpecifiers(source)) {
    if (!/^[./]/.test(spec)) continue;
    const target = new URL(spec, url).href;
    const imported = enginePath(starter, target);
    const chunk = imported !== null && pathname(target) === chunkOf(starter, imported);
    if (chunk && imported === path) {
      source = `${source.slice(0, start)}${moduleBase}${path.slice(1)}${search || "?"}&chunk${source.slice(end)}`;
      continue;
    }
    const generation = imported === null ? undefined : generationOf?.(imported);
    const reloaded =
      generation === undefined
        ? target
        : `${moduleBase}${imported!.slice(1)}?zeitwerk=${generation}${chunk ? "&chunk" : ""}`;
    source = `${source.slice(0, start)}${reloaded}${source.slice(end)}`;
  }
  return source;
}
