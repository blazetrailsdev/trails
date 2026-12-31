import * as ts from "typescript-5";
import { FILTER_MACROS } from "./controllers.js";
import { JOB_MACROS } from "./jobs.js";
import { LEVELS } from "./levels.js";
import type { App } from "./load-config.js";
import { Digest, Dir, File, getFs, getPath } from "./sibling.js";

type Entries = Record<string, [day: number, extracted: unknown]>;

const KEPT_DAYS = 14;

export function filterMacros(levels: App["levels"]): string[] {
  const jobs = Object.values(JOB_MACROS).flat();
  return [...new Set([...FILTER_MACROS, ...(levels.controllers.filters ?? []), ...jobs])];
}

async function gitCommonDir(dir: string): Promise<string | null> {
  const dotGit = File.join(dir, ".git");
  if (await File.isDirectoryAsync(dotGit)) return dotGit;
  if (!(await File.isFileAsync(dotGit))) return null;
  const pointer = /^gitdir:\s*(.+)$/m.exec(await File.readAsync(dotGit));
  if (!pointer) return null;
  const gitDir = File.expandPath(pointer[1].trim(), dir);
  const commonDir = File.join(gitDir, "commondir");
  if (!(await File.isFileAsync(commonDir))) return gitDir;
  return File.expandPath((await File.readAsync(commonDir)).trim(), gitDir);
}

export async function cacheFile(tsRoot: string): Promise<string> {
  for (let dir = tsRoot; ; dir = File.dirname(dir)) {
    const common = await gitCommonDir(dir);
    if (common !== null) {
      const id = Digest.SHA1.hexdigest(tsRoot.slice(dir.length)).slice(0, 12);
      return File.join(common, "parity-cache", "app", `${id}.json`);
    }
    if (File.dirname(dir) === dir) return File.join(tsRoot, "tmp", "cache", "app-parity.json");
  }
}

async function extractorVersion(...versions: unknown[]): Promise<string> {
  const { dirname } = import.meta;
  const files = (await Dir.globAsync("**/*.{ts,rb}", 0, { base: dirname })).sort();
  const sources = await Promise.all(files.map((f) => File.readAsync(File.join(dirname, f))));
  return Digest.SHA1.hexdigest(JSON.stringify([ts.version, versions, files, sources]));
}

async function readEntries(file: string): Promise<Entries> {
  try {
    return (JSON.parse(await File.readAsync(file)) as Entries | null) ?? {};
  } catch {
    return {};
  }
}

export class ExtractCache {
  readonly parsed: string[] = [];
  readonly #used: Entries = {};

  constructor(
    private readonly file: string | null = null,
    private readonly version = "",
    private readonly saved: Entries = {},
    private readonly today = Math.floor(Date.now() / 86_400_000),
  ) {}

  static async open(app: Pick<App, "tsRoot" | "levels">, ruby = ""): Promise<ExtractCache> {
    const { levels } = app;
    const paths = LEVELS.map((level) => levels[level].paths);
    const macros = [levels.models, levels.jobs, levels.other].map((level) => level.macros);
    const { framework } = levels.tests;
    const version = await extractorVersion(ruby, filterMacros(levels), macros, paths, framework);
    const file = await cacheFile(app.tsRoot);
    return new ExtractCache(file, version, await readEntries(file));
  }

  async fetch<T>(
    side: string,
    sources: Readonly<Record<string, string>>,
    parse: (missed: Record<string, string>) => Promise<Record<string, T>> | Record<string, T>,
  ): Promise<Record<string, T>> {
    const found: Record<string, T> = {};
    const missed: Record<string, string> = {};
    const keyOf = (file: string): string =>
      Digest.SHA1.hexdigest([this.version, side, file, sources[file]].join("\0"));
    for (const [file, source] of Object.entries(sources)) {
      const key = keyOf(file);
      if (Object.hasOwn(this.saved, key)) found[file] = this.saved[key][1] as T;
      else missed[file] = source;
    }
    if (Object.keys(missed).length > 0) Object.assign(found, await parse(missed));
    this.parsed.push(...Object.keys(missed));
    for (const file of Object.keys(sources)) this.#used[keyOf(file)] = [this.today, found[file]];
    return found;
  }

  async fetchTs<T>(file: string, source: string, parse: () => T): Promise<T> {
    return (await this.fetch("ts", { [file]: source }, () => ({ [file]: parse() })))[file];
  }

  async save(): Promise<void> {
    if (this.file === null) return;
    if (Object.keys(this.#used).every((key) => this.saved[key]?.[0] === this.today)) return;
    const others = Object.entries(await readEntries(this.file)).filter(
      ([, [day]]) => day > this.today - KEPT_DAYS,
    );
    const partial = `${this.file}.${crypto.randomUUID()}.tmp`;
    try {
      await getFs().mkdir?.(getPath().dirname(this.file), { recursive: true });
      const entries: Entries = { ...Object.fromEntries(others), ...this.#used };
      await File.writeAsync(partial, JSON.stringify(entries));
      await File.renameAsync(partial, this.file);
    } catch {
      await File.deleteAsync(partial).catch(() => {});
    }
  }
}
