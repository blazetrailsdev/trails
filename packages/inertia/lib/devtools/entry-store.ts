import { atomicWrite } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { JSON } from "@blazetrails/ruby-compat/json";
import { Process } from "@blazetrails/ruby-compat/process";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Trails } from "@blazetrails/trailties";
import { InertiaRails } from "../namespaces.js";
import type { Config } from "./config.js";
import type { Entry } from "./entry-builder.js";

type Meta = Record<string, unknown>;

export interface ListOptions {
  component?: string | null;
  types?: string[];
  exclude?: string[];
  offset?: number | null;
  limit?: number | null;
}

export class EntryStore {
  static readonly ID_FORMAT = /^\d{19}-[0-9a-f]{16}$/i;
  static readonly NO_TAB = "_";
  static readonly TAB_PATTERN = /^[\w-]{1,64}$/;
  static readonly SUPPRESS_SECONDS = 30;

  /** @internal */
  private _suppressedUntil: number | null = null;

  static generateId(): string {
    return `${Process.clockGettime(Process.CLOCK_REALTIME, ":nanosecond")}-${SecureRandom.hex(8)}`;
  }

  async read(id: string): Promise<Entry | null> {
    if (!EntryStore.ID_FORMAT.test(id)) return null;

    const file = (await Dir.globAsync(File.join(this.path(), "*", `${id}.json`)))[0];
    return file != null ? this.readJson(file) : null;
  }

  /** @missingRailsCall dig — PERMANENT */
  async list({
    component = null,
    types = [],
    exclude = [],
    offset = null,
    limit = null,
  }: ListOptions = {}): Promise<Meta[]> {
    const files = (await this.entryFiles())
      .map((file): [string, string] => [File.basename(file), file])
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
    let metas: Meta[] = [];
    for (const [, file] of files) {
      const meta = (await this.readJson(file))?.["__meta"] as Meta | undefined;
      if (meta && this.isListed(meta, component, types, exclude)) metas.push(meta);
    }
    if (offset != null && offset > 0) metas = metas.slice(offset);
    return limit != null ? metas.slice(0, Math.max(limit, 1)) : metas;
  }

  async write(
    id: string,
    entry: Entry,
    { tabUuid = null }: { tabUuid?: string | null } = {},
  ): Promise<void> {
    try {
      if (!EntryStore.ID_FORMAT.test(id)) {
        throw new ArgumentError("Invalid Inertia DevTools entry id.");
      }
      if (this.isSuppressed()) return;

      await this.writeFile(
        id,
        entry,
        File.join(
          this.path(),
          EntryStore.TAB_PATTERN.test(tabUuid ?? "") ? tabUuid! : EntryStore.NO_TAB,
        ),
      );
      this._suppressedUntil = null;
    } catch (e) {
      if (!(e instanceof SystemCallError || e instanceof IOError)) throw e;
      await this.suppress(e);
    }
  }

  /** @internal */
  private path(): string {
    return File.expandPath(this.config().storagePath, String(Trails.root()));
  }

  /** @internal */
  private async writeFile(id: string, entry: Entry, dir: string): Promise<void> {
    const newTab = !(await File.isDirectoryAsync(dir));
    await FileUtils.mkdirPAsync(dir, { mode: 0o700 });
    await atomicWrite(File.join(dir, `${id}.json`), (file) => file.write(JSON.generate(entry)));

    await this.evict(dir);
    if (newTab) await this.expire();
  }

  /** @internal */
  private async evict(dir: string): Promise<void> {
    const limit = this.config().limit;
    if (!(limit > 0)) return;

    const files = await Dir.globAsync(File.join(dir, "*.json"));
    if (files.length > limit) await FileUtils.rmFAsync(files.slice(0, files.length - limit));
  }

  /** @internal */
  private async expire(): Promise<void> {
    const cutoff = Date.now() - this.config().ttl * 3_600_000;

    for (const file of await this.entryFiles()) {
      try {
        if ((await File.mtimeAsync(file)).getTime() < cutoff) await FileUtils.rmFAsync(file);
      } catch (e) {
        if (!(e instanceof SystemCallError)) throw e;
        continue;
      }
    }
    for (const dir of await Dir.globAsync(File.join(this.path(), "*/"))) {
      try {
        if (Dir.isEmpty(dir) && (await File.mtimeAsync(dir)).getTime() < cutoff) {
          await Dir.deleteAsync(dir);
        }
      } catch (e) {
        if (!(e instanceof SystemCallError)) throw e;
        continue;
      }
    }
  }

  /** @internal */
  private isListed(
    meta: Meta,
    component: string | null,
    types: string[],
    exclude: string[],
  ): boolean {
    return (
      (component == null || meta["component"] === component) &&
      (types.length === 0 || types.includes(meta["requestType"] as string)) &&
      !exclude.includes(meta["requestType"] as string)
    );
  }

  /** @internal */
  private entryFiles(): Promise<string[]> {
    return Dir.globAsync(File.join(this.path(), "*", "*.json"));
  }

  /**
   * @internal
   * @missingRailsCall read — PERMANENT
   */
  private async readJson(file: string): Promise<Record<string, unknown> | null> {
    try {
      const parsed: unknown = JSON.parse(await File.readAsync(file));
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch (e) {
      if (!(e instanceof SystemCallError || e instanceof JSON.ParserError)) throw e;
      return null;
    }
  }

  /** @internal */
  private isSuppressed(): boolean {
    return this._suppressedUntil != null && this.monotonic() < this._suppressedUntil;
  }

  /** @internal */
  private async suppress(error: Error): Promise<void> {
    const reported = this._suppressedUntil == null ? InertiaRails.Devtools!.report(error) : null;
    this._suppressedUntil = this.monotonic() + EntryStore.SUPPRESS_SECONDS;
    await reported;
  }

  /** @internal */
  private monotonic(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }

  /** @internal */
  private config(): Config {
    return InertiaRails.Devtools!.config();
  }
}
