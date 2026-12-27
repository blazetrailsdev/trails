import { ActiveSupportJSON, exceptBang, isBlank } from "@blazetrails/activesupport";
import { product } from "@blazetrails/ruby-compat/array";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { File } from "@blazetrails/ruby-compat/file";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { InertiaRails } from "../namespaces.js";
import type { Badges } from "./prop-classifier.js";
import { Redaction } from "./redaction.js";
import { SourceLocator, type Source } from "./source-locator.js";

type Json = Record<string, unknown>;

export interface Row extends Partial<Omit<Badges, "inertiaType">> {
  shared: boolean;
  inertiaType: string | null;
  reset?: boolean;
  rescued?: boolean;
  shareSource?: Source;
  renderSource?: Source;
}

export interface CollectorOptions {
  component: string;
  renderSource: Source | null;
  shareSources: Record<string, Source | null>;
  propSources: Record<string, Source>;
  sharedKeys: string[];
}

export class Collector {
  static readonly PLAIN_ROW: Readonly<Row> = Object.freeze({ shared: false, inertiaType: null });
  static readonly COMPONENT_EXTENSIONS: readonly string[] = Object.freeze([
    "jsx",
    "tsx",
    "vue",
    "svelte",
    "js",
    "ts",
  ]);
  /** @internal */
  static readonly MISSING = Object.freeze({});

  readonly component: string;
  page: unknown;
  /** @internal */
  private _renderSource: Source | null;
  /** @internal */
  private _shareSources: Record<string, Source | null>;
  /** @internal */
  private _propSources: Record<string, Source>;
  /** @internal */
  private _sharedKeys: string[];
  /** @internal */
  private _rows: Record<string, Row>;
  /** @internal */
  private _storedPage?: Json;
  /** @internal */
  private _pageJson?: Json;

  constructor({
    component,
    renderSource,
    shareSources,
    propSources,
    sharedKeys,
  }: CollectorOptions) {
    this.component = component;
    this._renderSource = renderSource;
    this._shareSources = shareSources;
    this._propSources = propSources;
    this._sharedKeys = sharedKeys;
    this._rows = {};
    this.page = null;
  }

  addProp(path: string, badges: Badges, { reset = false }: { reset?: boolean } = {}): void {
    const row: Row = { shared: this._sharedKeys.includes(path), inertiaType: badges.inertiaType };
    for (const [name, value] of Object.entries(exceptBang({ ...badges }, "inertiaType"))) {
      if (rtest(value)) Object.assign(row, { [name]: value });
    }
    if (reset) row.reset = true;

    this._rows[path] = row;
  }

  async build(): Promise<Json> {
    const props = this.pageJson()["props"] as Json;
    const rows: Record<string, Row> = {};
    for (const [path, row] of Object.entries(this._rows)) {
      if (this.isRescued(path)) rows[path] = { ...row, rescued: true };
      else if (this.isListed(path, row) && this.isFound(props, path)) rows[path] = row;
    }
    await this.linkSources(rows);
    for (const key of Object.keys(props)) rows[key] ??= Collector.PLAIN_ROW;

    return {
      props: rows,
      propValues: this.valuesAt(this.storedPage()["props"], Object.keys(rows)),
      renderSource: this._renderSource,
      componentPath: await this.componentPath(),
    };
  }

  storedPage(): Json {
    return (this._storedPage ??= {
      ...(Redaction.redactExactKeys(this.pageJson()) as Json),
      url: Redaction.redactUrl(this.pageJson()["url"] as string),
    });
  }

  /** @internal */
  private pageJson(): Json {
    return (this._pageJson ??= JSON.parse(ActiveSupportJSON.encode(this.page)) as Json);
  }

  /**
   * @internal
   * @missingRailsArgs product — PERMANENT
   */
  private async componentPath(): Promise<string | null> {
    if (isBlank(this.component)) return null;

    const candidates = product(
      [InertiaRails.Devtools!.config().componentPaths ?? []].flat(),
      Collector.COMPONENT_EXTENSIONS,
    ).map(([root, extension]) =>
      File.expandPath(`${root}/${this.component}.${extension}`, String(Trails.root())),
    );
    for (const path of candidates) if (await File.isFileAsync(path)) return path;
    return null;
  }

  /** @internal */
  private isListed(path: string, row: Row): boolean {
    return (
      !path.includes(".") || Object.keys(row).length > 2 || row.shared || row.inertiaType != null
    );
  }

  /** @internal */
  private isRescued(path: string): boolean {
    return ((this.pageJson()["rescuedProps"] ?? []) as string[]).includes(path);
  }

  /** @internal */
  private isShared(path: string): boolean {
    return this._sharedKeys.includes(this.topKey(path));
  }

  /** @internal */
  private topKey(path: string): string {
    return path.split(".")[0];
  }

  /** @internal */
  private async linkSources(rows: Record<string, Row>): Promise<void> {
    const [shared, rendered] = partition(Object.keys(rows), (path) => this.isShared(path));
    for (const path of shared) {
      const source = this._shareSources[this.topKey(path)];
      if (source) rows[path] = { ...rows[path], shareSource: source };
    }

    const renderSources = this._renderSource
      ? await SourceLocator.keySources(this._renderSource, rendered)
      : {};
    for (const path of rendered) {
      const source = this._propSources[path] ?? renderSources[path];
      if (source) rows[path] = { ...rows[path], renderSource: source };
    }
  }

  /** @internal */
  private isFound(props: unknown, path: string): boolean {
    return this.dig(props, path) !== Collector.MISSING;
  }

  /** @internal */
  private valuesAt(props: unknown, paths: string[]): Json {
    const values: Json = {};
    for (const path of paths) {
      const value = this.dig(props, path);
      if (value !== Collector.MISSING) values[path] = value;
    }
    return values;
  }

  /** @internal */
  private dig(props: unknown, path: string): unknown {
    let current = props;
    for (const segment of path.split(".")) {
      if (Array.isArray(current)) {
        const index = kernelInteger(segment, undefined, { exception: false }) as number | null;
        if (index == null || index >= current.length) return Collector.MISSING;

        current = current.at(index);
      } else if (typeof current === "object" && current !== null) {
        if (!Object.hasOwn(current, segment)) return Collector.MISSING;

        current = (current as Json)[segment];
      } else {
        return Collector.MISSING;
      }
    }
    return current;
  }
}
