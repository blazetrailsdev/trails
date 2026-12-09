import "../constants.file-store.generated.js";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { ActiveSupport } from "../namespaces.js";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { CacheOptions, CacheStore } from "./index.js";
import { Entry } from "./entry.js";
import { ArgumentError, Store, inspectOptions, type StoreOptions } from "./store.js";
import { atomicWrite } from "../core-ext/file/atomic.js";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { Digest } from "../digest.js";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";

export const FILENAME_MAX_SIZE = 226;
const FILEPATH_MAX_SIZE = 900;
const GITKEEP_FILES = [".gitkeep", ".keep"];
const LOCK_RETRY_MS = 10;

function dirFormatter(dir: number): string {
  return dir.toString(16).toUpperCase().padStart(3, "0");
}

const UTF8 = new TextEncoder();

/** @noRailsEquivalent PERMANENT */
function adler32(data: string): number {
  let a = 1;
  let b = 0;
  for (const byte of UTF8.encode(data)) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return b * 0x10000 + a;
}

/** @noRailsEquivalent PERMANENT */
function encodeWwwFormComponent(str: string): string {
  return encodeURIComponent(str)
    .replace(/[!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");
}

/** @noRailsEquivalent PERMANENT */
function decodeWwwFormComponent(str: string): string {
  return decodeURIComponent(str.replace(/\+/g, " "));
}

export class FileStore extends Store implements CacheStore {
  get cachePath(): string {
    return this._cachePath;
  }

  static supportsCacheVersioning(): boolean {
    return true;
  }

  private _cachePath: string;

  constructor(cachePath: string | Pathname, options?: CacheOptions) {
    super(options ?? {});
    if (cachePath === undefined) {
      throw new ArgumentError("wrong number of arguments (given 0, expected 1)");
    }
    this._cachePath = String(cachePath);
  }

  override async clear(): Promise<void> {
    try {
      const rootDirs = (await Dir.childrenAsync(this.cachePath)).filter(
        (f) => !GITKEEP_FILES.includes(f),
      );
      await FileUtils.rmRAsync(rootDirs.map((f) => File.join(this.cachePath, f)));
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "ENOENT" && code !== "ENOTEMPTY") throw error;
    }
  }

  override async cleanup(options?: CacheOptions): Promise<void> {
    options = this.mergedOptions(options);
    await this.searchDir(this.cachePath, async (fname) => {
      const entry = await this.readEntry(fname, options);
      if (entry && entry.isExpired()) await this.deleteEntry(fname, options);
    });
  }

  override async increment(
    name: string,
    amount = 1,
    options?: StoreOptions,
  ): Promise<number | null> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("increment", key, { amount }, () =>
      this.modifyValue(name, amount, options),
    );
  }

  override async decrement(
    name: string,
    amount = 1,
    options?: StoreOptions,
  ): Promise<number | null> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("decrement", key, { amount }, () =>
      this.modifyValue(name, -amount, options),
    );
  }

  override async deleteMatched(matcher: string | RegExp, options?: StoreOptions): Promise<void> {
    options = this.mergedOptions(options);
    if (typeof matcher === "string") matcher = new RegExp(matcher);
    matcher = this.keyMatcher(matcher, options);

    await this.instrument("delete_matched", String(matcher), undefined, async () => {
      await this.searchDir(this.cachePath, async (path) => {
        const key = this.filePathKey(path);
        if (key.match(matcher) !== null) await this.deleteEntry(path, options);
      });
    });
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)} cache_path=${this._cachePath}, options=${inspectOptions(
      this.options,
    )}>`;
  }

  protected async readEntry(key: string, _options: StoreOptions): Promise<Entry | null> {
    const payload = await this.readSerializedEntry(key);
    if (payload != null) {
      const entry = this.deserializeEntry(payload);
      return entry instanceof Entry ? entry : null;
    }
    return null;
  }

  protected async readSerializedEntry(key: string): Promise<Uint8Array | null> {
    try {
      return (await File.isExistAsync(key)) ? await File.binreadAsync(key) : null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      Store.logger?.error?.(`FileStoreError (${message}): ${message}`);
      return null;
    }
  }

  protected async writeEntry(
    key: string,
    entry: Entry,
    options: StoreOptions = {},
  ): Promise<boolean> {
    return await this.writeSerializedEntry(
      key,
      this.serializeEntry(entry, options) as string,
      options,
    );
  }

  protected async writeSerializedEntry(
    key: string,
    payload: string,
    options: StoreOptions,
  ): Promise<boolean> {
    if (options.unlessExist && (await File.isExistAsync(key))) return false;
    await this.ensureCachePath(File.dirname(key));
    await atomicWrite(
      key,
      this.cachePath,
      async (f) => await f.writeAsync(Buffer.from(payload, "latin1")),
    );
    return true;
  }

  protected async deleteEntry(key: string, _options: StoreOptions): Promise<boolean> {
    if (await File.isExistAsync(key)) {
      try {
        await File.deleteAsync(key);
        await this.deleteEmptyDirectories(File.dirname(key));
        return true;
      } catch (error) {
        if (await File.isExistAsync(key)) throw error;
        return false;
      }
    } else {
      return false;
    }
  }

  protected async lockFile<T>(fileName: string, block: () => Promise<T>): Promise<T> {
    if (await File.isExistAsync(fileName)) {
      return await File.openAsync(fileName, "r+", async (f) => {
        try {
          while ((await f.flockAsync(File.LOCK_EX | File.LOCK_NB)) === false) {
            await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
          }
          return await block();
        } finally {
          await f.flockAsync(File.LOCK_UN);
        }
      });
    } else {
      return await block();
    }
  }

  protected override async normalizeKey(key: unknown, options?: StoreOptions): Promise<string> {
    key = await super.normalizeKey(key, options);
    let fname = encodeWwwFormComponent(key as string);

    if (fname.length > FILEPATH_MAX_SIZE) {
      fname = Digest.hexdigest(key as string);
    }

    let hash = adler32(fname);
    const dir1 = hash % 0x1000;
    hash = Math.floor(hash / 0x1000);
    const dir2 = hash % 0x1000;

    let fnamePaths: string[];
    if (fname.length < FILENAME_MAX_SIZE) {
      fnamePaths = [fname];
    } else {
      fnamePaths = [];
      do {
        fnamePaths.push(fname.slice(0, FILENAME_MAX_SIZE));
        fname = fname.slice(FILENAME_MAX_SIZE);
      } while (fname !== "");
    }

    return File.join(this.cachePath, dirFormatter(dir1), dirFormatter(dir2), ...fnamePaths);
  }

  /** @missingRailsCall delete — PERMANENT */
  protected filePathKey(path: string): string {
    const sep = File.SEPARATOR;
    const fname = path.slice(this.cachePath.length).split(sep).slice(3).join("");
    return decodeWwwFormComponent(fname);
  }

  private async deleteEmptyDirectories(dir: string): Promise<void> {
    if ((await File.realpathAsync(dir)) === (await File.realpathAsync(this.cachePath))) return;
    if (isEmpty(await Dir.childrenAsync(dir))) {
      try {
        await Dir.deleteAsync(dir);
      } catch {}
      await this.deleteEmptyDirectories(File.dirname(dir));
    }
  }

  protected async ensureCachePath(path: string): Promise<void> {
    if (!(await File.isExistAsync(path))) await FileUtils.makedirsAsync(path);
  }

  protected async searchDir(dir: string, callback: (path: string) => Promise<void>): Promise<void> {
    if (!(await File.isExistAsync(dir))) return;
    for (const d of await Dir.childrenAsync(dir)) {
      const name = File.join(dir, d);
      if (await File.isDirectoryAsync(name)) {
        await this.searchDir(name, callback);
      } else {
        await callback(name);
      }
    }
  }

  private async modifyValue(name: string, amount: number, options: StoreOptions): Promise<number> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    const version = (await this.normalizeVersion(name, options)) ?? null;
    amount = kernelInteger(amount);

    return await this.lockFile(key, async () => {
      let entry = await this.readEntry(key, options);

      if (!entry || entry.isExpired() || entry.isMismatched(version)) {
        await this.write(name, amount, options);
        return amount;
      } else {
        const num = toI(entry.value) + amount;
        entry = new Entry(num, { expiresAt: entry.expiresAt, version: entry.version });
        await this.writeEntry(key, entry);
        return num;
      }
    });
  }
}

function toI(value: unknown): number {
  if (typeof value === "number") return Math.trunc(value);
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    const m = value.match(/^\s*[-+]?\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }
  return 0;
}

ActiveSupport.Cache.FileStore = FileStore;
