import * as ts from "typescript-5";
import { FILTER_MACROS } from "./controllers.js";
import type { App } from "./load-config.js";
import { Digest, Dir, File, getFs, getPath } from "./sibling.js";

type Side = "ruby" | "ts";

type Entry = [digest: string, extracted: unknown];

export function filterMacros(levels: App["levels"]): string[] {
  return [...new Set([...FILTER_MACROS, ...(levels.controllers.filters ?? [])])];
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

async function extractorVersion(macros: readonly string[]): Promise<string> {
  const { dirname } = import.meta;
  const files = (await Dir.globAsync("**/*.{ts,rb}", 0, { base: dirname })).sort();
  const sources = await Promise.all(files.map((f) => File.readAsync(File.join(dirname, f))));
  return Digest.SHA1.hexdigest(JSON.stringify([ts.version, macros, files, sources]));
}

export class ExtractCache {
  readonly parsed: string[] = [];
  readonly #used: Record<string, Entry> = {};

  constructor(
    private readonly file: string | null = null,
    private readonly version = "",
    private readonly saved: Record<string, Entry> = {},
  ) {}

  static async open(app: Pick<App, "tsRoot" | "levels">): Promise<ExtractCache> {
    const version = await extractorVersion(filterMacros(app.levels));
    const file = await cacheFile(app.tsRoot);
    try {
      const saved = JSON.parse(await File.readAsync(file)) as Record<string, Entry> | null;
      return new ExtractCache(file, version, saved ?? {});
    } catch {
      return new ExtractCache(file, version);
    }
  }

  async fetch<T>(
    side: Side,
    sources: Readonly<Record<string, string>>,
    parse: (missed: Record<string, string>) => Promise<Record<string, T>> | Record<string, T>,
  ): Promise<Record<string, T>> {
    const missed: Record<string, string> = {};
    for (const [file, source] of Object.entries(sources)) {
      const digest = Digest.SHA1.hexdigest(`${this.version}\0${source}`);
      const key = `${side}:${file}`;
      this.#used[key] = [digest, null];
      if (Object.hasOwn(this.saved, key) && this.saved[key][0] === digest) {
        this.#used[key] = this.saved[key];
      } else {
        missed[file] = source;
      }
    }
    if (Object.keys(missed).length > 0) {
      for (const [file, extracted] of Object.entries(await parse(missed))) {
        this.parsed.push(file);
        this.#used[`${side}:${file}`][1] = extracted;
      }
    }
    return Object.fromEntries(
      Object.keys(sources).map((file) => [file, this.#used[`${side}:${file}`][1] as T]),
    );
  }

  async fetchTs<T>(file: string, source: string, parse: () => T): Promise<T> {
    return (await this.fetch("ts", { [file]: source }, () => ({ [file]: parse() })))[file];
  }

  async save(): Promise<void> {
    if (this.file === null) return;
    const isSame = Object.keys(this.saved).length === Object.keys(this.#used).length;
    if (isSame && this.parsed.length === 0) return;
    const partial = `${this.file}.${crypto.randomUUID()}.tmp`;
    try {
      await getFs().mkdir?.(getPath().dirname(this.file), { recursive: true });
      await File.writeAsync(partial, JSON.stringify(this.#used));
      await File.renameAsync(partial, this.file);
    } catch {
      await File.deleteAsync(partial).catch(() => {});
    }
  }
}
