import { asJson, isPlainObject } from "@blazetrails/activesupport";
import { rbObjClassname, rbObjIsProc, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Trails } from "@blazetrails/trailties";
import { AlwaysProp } from "./always-prop.js";
import { BaseProp } from "./base-prop.js";
import type { Recorder } from "./devtools/recorder.js";
import { IgnoreOnFirstLoadProp } from "./ignore-on-first-load-prop.js";
import { InertiaRails } from "./namespaces.js";
import type { PropCacheable } from "./prop-cacheable.js";
import type { PropEvaluator } from "./prop-evaluator.js";
import type { LiveMetadata, PropLiveable } from "./prop-liveable.js";
import type { PropMergeable } from "./prop-mergeable.js";
import type { PropOnceable } from "./prop-onceable.js";
import { DottedKeys } from "./props-resolver/dotted-keys.js";
import { PartialFilter } from "./props-resolver/partial-filter.js";
import type { ScrollMetadataProps } from "./scroll-metadata.js";
import { ScrollProp } from "./scroll-prop.js";

const SKIP = Object.freeze({});

const PLAIN_CLASSES = new Set(["string", "number", "bigint", "undefined", "boolean"]);

/** @noRailsEquivalent PERMANENT */
export interface Serializer {
  toInertia(): unknown;
}

export type AnyProp = BaseProp &
  Partial<
    OmitThisParameters<typeof PropMergeable> &
      OmitThisParameters<typeof PropOnceable> &
      OmitThisParameters<typeof PropCacheable> &
      OmitThisParameters<typeof PropLiveable>
  > & {
    group?: string;
    matchOn?: string[] | null;
    appendsAtPaths?: string[];
    prependsAtPaths?: string[];
    onceKey?: unknown;
    isDeferred?(): unknown;
    isRescue?(): unknown;
  };

type OmitThisParameters<T> = { [K in keyof T]: OmitThisParameter<T[K]> };

export interface Visit {
  component?: boolean | null;
  only?: string[] | null;
  except?: string[] | null;
  reset?: string[] | null;
  exceptOnce?: string[] | null;
  scrollIntent?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface Metadata {
  deferredProps?: Record<string, string[]>;
  scrollProps?: Record<string, ScrollMetadataProps & { reset: boolean }>;
  mergeProps?: string[];
  prependProps?: string[];
  deepMergeProps?: string[];
  matchPropsOn?: string[];
  onceProps?: Record<string, { prop: string; expiresAt?: number }>;
  liveProps?: Record<string, LiveMetadata>;
  rescuedProps?: string[];
}

type Props = Record<string, unknown>;
type Kind = "plain" | "serializer" | "hash" | "array" | "prop" | "closure";
type Selection = "all" | "partial" | "none";

export class PropsResolver {
  static readonly DottedKeys = DottedKeys;

  /** @internal */
  private _props: Props;
  /** @internal */
  private _evaluator: PropEvaluator;
  /** @internal */
  private _recorder: Recorder | null;
  /** @internal */
  private _partialComponent: boolean;
  /** @internal */
  private _filter: PartialFilter | null = null;
  /** @internal */
  private _resetKeys: string[];
  /** @internal */
  private _exceptOnceKeys: string[];
  /** @internal */
  private _scrollIntent: unknown;
  /** @internal */
  private _deferred: NonNullable<Metadata["deferredProps"]> = {};
  /** @internal */
  private _merge: string[] = [];
  /** @internal */
  private _prepend: string[] = [];
  /** @internal */
  private _deepMerge: string[] = [];
  /** @internal */
  private _matchOn: string[] = [];
  /** @internal */
  private _once: NonNullable<Metadata["onceProps"]> = {};
  /** @internal */
  private _scroll: NonNullable<Metadata["scrollProps"]> = {};
  /** @internal */
  private _live: NonNullable<Metadata["liveProps"]> = {};
  /** @internal */
  private _rescued: string[] = [];
  /** @internal */
  private _keys: (string | number)[] = [];
  /** @internal */
  private _whole = true;
  /** @internal */
  private _path: string | null = null;

  static isSerializer(value: unknown): value is Serializer {
    return rbObjRespondTo(value, "toInertia");
  }

  constructor(
    props: Props,
    {
      evaluator,
      visit = {},
      recorder = null,
    }: { evaluator: PropEvaluator; visit?: Visit; recorder?: Recorder | null },
  ) {
    this._props = props;
    this._evaluator = evaluator;
    this._recorder = recorder;
    this._partialComponent = visit.component ?? false;
    if (this._partialComponent) {
      this._filter = PartialFilter.build(visit.only ?? [], visit.except ?? []);
    }
    this._resetKeys = visit.reset ?? [];
    this._exceptOnceKeys = visit.exceptOnce ?? [];
    this._scrollIntent = visit.scrollIntent;
  }

  async resolve(): Promise<[Props, Metadata]> {
    this._deferred = {};
    this._merge = [];
    this._prepend = [];
    this._deepMerge = [];
    this._matchOn = [];
    this._once = {};
    this._scroll = {};
    this._live = {};
    this._rescued = [];

    this._keys = [];
    this._whole = this._filter == null;

    const props = new DottedKeys(this._props).expand();
    return [await this.resolveHash(props), this.buildMetadata()];
  }

  /** @internal */
  private get resetKeys(): string[] {
    return this._resetKeys;
  }

  /** @internal */
  private get exceptOnceKeys(): string[] {
    return this._exceptOnceKeys;
  }

  /** @internal */
  private buildMetadata(): Metadata {
    const metadata: Metadata = {};

    if (Object.keys(this._deferred).length > 0) metadata.deferredProps = this._deferred;
    if (Object.keys(this._scroll).length > 0) metadata.scrollProps = this._scroll;
    if (this._merge.length > 0) metadata.mergeProps = this._merge;
    if (this._prepend.length > 0) metadata.prependProps = this._prepend;
    if (this._deepMerge.length > 0) metadata.deepMergeProps = this._deepMerge;
    if (this._matchOn.length > 0) metadata.matchPropsOn = this._matchOn;
    if (Object.keys(this._once).length > 0) metadata.onceProps = this._once;
    if (Object.keys(this._live).length > 0) metadata.liveProps = this._live;
    if (this._rescued.length > 0) metadata.rescuedProps = this._rescued;

    return metadata;
  }

  /** @internal */
  private async resolveHash(hash: Props | Map<string, unknown>): Promise<Props> {
    const selection = this.hashSelection();
    if (selection === "all" && !this._whole) {
      return this.whole(() => this.resolveEntries(hash, selection));
    }

    return this.resolveEntries(hash, selection);
  }

  /** @internal */
  private async resolveEntries(
    hash: Props | Map<string, unknown>,
    selection: Selection,
  ): Promise<Props> {
    const plainLeaves = this._recorder == null && selection === "all";
    const props: Props = {};
    for (const [key, value] of hash instanceof Map ? hash : Object.entries(hash)) {
      if (selection === "none" && !(value instanceof AlwaysProp)) continue;

      if (plainLeaves && (value === null || PLAIN_CLASSES.has(typeof value))) {
        props[key] = value;
        continue;
      }

      const prop = await this.at(key, () => this.resolveProp(value));
      if (prop !== SKIP) props[key] = prop;
    }
    return props;
  }

  /** @internal */
  private async resolveProp(value: unknown): Promise<unknown> {
    if (this.isSkipped() && !(value instanceof AlwaysProp)) return SKIP;

    if (!(value instanceof BaseProp)) this.record(value);
    return this.resolveValue(value);
  }

  /** @internal */
  private async resolveArray(array: unknown[]): Promise<unknown[]> {
    if (!(this._filter?.isNamesChildren(this.path) || this.isNeedsTransform(array))) return array;

    const resolved: unknown[] = [];
    for (const [index, item] of array.entries()) {
      resolved.push(await this.at(index, () => this.resolveElement(item)));
    }
    return resolved;
  }

  /** @internal */
  private async resolveElement(item: unknown): Promise<unknown> {
    const kind = this.valueKind(item);
    if (kind === "hash") return this.resolveHash(item as Props);
    if (this.isSkipped()) return null;

    const element = await this.resolveValue(item, kind);
    return element !== SKIP ? element : null;
  }

  /** @internal */
  private async resolveValue(value: unknown, kind: Kind = this.valueKind(value)): Promise<unknown> {
    switch (kind) {
      case "serializer":
        return this.resolveReturned(value, await this.toInertia(value as Serializer));
      case "prop":
        return this.resolvePropType(value as AnyProp);
      case "closure":
        return this.resolveReturned(value, await this._evaluator.call(value));
      case "hash":
        return this.skipIfEmptied(value as Props, await this.resolveHash(value as Props));
      case "array":
        return this.resolveArray(value as unknown[]);
      default:
        return isThenable(value) ? this.resolveValue(await value) : value;
    }
  }

  /** @internal */
  private async resolveReturned(from: unknown, returned: unknown): Promise<unknown> {
    return returned === from ? returned : this.resolveValue(returned);
  }

  /** @internal */
  private async resolvePropType(prop: AnyProp): Promise<unknown> {
    if (prop instanceof ScrollProp) prop = prop.withMergeIntent(this._scrollIntent) as AnyProp;
    await this.collectMetadata(prop, this.path);
    if (this.isWaitsForPartialReload(prop) || this.isExcludedByOnceCache(prop, this.path)) {
      return SKIP;
    }

    this.record(prop);
    return prop.isRescue?.() ? this.evaluateRescued(prop) : this.evaluate(prop);
  }

  /** @internal */
  private async evaluate(prop: AnyProp): Promise<unknown> {
    const returned = await this._evaluator.call(prop);
    return prop instanceof AlwaysProp
      ? this.whole(() => this.resolveValue(returned))
      : this.resolveValue(returned);
  }

  /** @internal */
  private async evaluateRescued(prop: AnyProp): Promise<unknown> {
    try {
      const resolved = await this.evaluate(prop);
      if (resolved === SKIP) return SKIP;

      return await asJson(resolved);
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      this.reportRescuedError(e as Error);
      this._rescued.push(this.path);
      delete this._live[this.path];
      return SKIP;
    }
  }

  /** @internal */
  private skipIfEmptied(hash: Props | Map<string, unknown>, props: Props): unknown {
    const isEmpty = hash instanceof Map ? hash.size === 0 : Object.keys(hash).length === 0;
    return Object.keys(props).length === 0 && !isEmpty ? SKIP : props;
  }

  /** @internal */
  private async at<T>(key: string | number, block: () => Promise<T>): Promise<T> {
    const outer = this._path;
    try {
      this._keys.push(key);
      this._path = outer != null ? `${outer}.${key}` : null;
      return await block();
    } finally {
      this._keys.pop();
      this._path = outer;
    }
  }

  /** @internal */
  private get path(): string {
    return (this._path ??= this._keys.join("."));
  }

  /** @internal */
  private async whole<T>(block: () => Promise<T>): Promise<T> {
    const outer = this._whole;
    try {
      this._whole = true;
      return await block();
    } finally {
      this._whole = outer;
    }
  }

  /** @internal */
  private isSkipped(): boolean {
    return !this._whole && this.isExcludedByPartialRequest();
  }

  /** @internal */
  private async toInertia(value: Serializer): Promise<unknown> {
    await this._recorder?.serializerFound(value, this.path);
    return value.toInertia();
  }

  /** @internal */
  private record(value: unknown): void {
    this._recorder?.propResolved(this.path, value, { reset: this.resetKeys.includes(this.path) });
  }

  /** @internal */
  private hashSelection(): Selection {
    if (this._whole) return "all";
    if (this._keys.length === 0) return "partial";
    if (!this._filter!.isSelected(this.path)) return "none";

    return this._filter!.isNamesChildren(this.path) ? "partial" : "all";
  }

  /** @internal */
  private valueKind(value: unknown): Kind {
    if (value === null || PLAIN_CLASSES.has(typeof value)) return "plain";
    if ((this.constructor as typeof PropsResolver).isSerializer(value)) return "serializer";

    if (value instanceof Map || isPlainObject(value)) {
      return "hash";
    } else if (Array.isArray(value)) {
      return "array";
    } else if (value instanceof BaseProp) {
      return "prop";
    } else if (rbObjIsProc(value)) {
      return "closure";
    } else {
      return "plain";
    }
  }

  /** @internal */
  private isNeedsTransform(value: unknown): boolean {
    if (rbObjRespondTo(value, "toInertia")) return true;

    if (value instanceof Map || isPlainObject(value)) {
      for (const v of value instanceof Map ? value.values() : Object.values(value)) {
        if (v !== null && !PLAIN_CLASSES.has(typeof v) && this.isNeedsTransform(v)) return true;
      }
    } else if (Array.isArray(value)) {
      for (const v of value) {
        if (v !== null && !PLAIN_CLASSES.has(typeof v) && this.isNeedsTransform(v)) return true;
      }
    } else {
      return value instanceof BaseProp || rbObjIsProc(value) || isThenable(value);
    }
    return false;
  }

  /** @internal */
  private reportRescuedError(error: Error): void {
    if (rbObjRespondTo(Trails, "error")) {
      Trails.error.report(error, { handled: true });
    } else {
      Trails.logger?.error(
        `[inertia-rails] Rescued deferred prop error: ${rbObjClassname(error)}: ${error.message}`,
      );
    }
  }

  /** @internal */
  private async collectMetadata(prop: AnyProp, path: string): Promise<void> {
    this.collectDeferredMetadata(prop, path);
    await this.collectMergeMetadata(prop, path);
    this.collectOnceMetadata(prop, path);
    this.collectLiveMetadata(prop, path);
  }

  /** @internal */
  private collectDeferredMetadata(prop: AnyProp, path: string): void {
    if (!(prop.isDeferred?.() && !this.isRenderingPartialComponent())) return;
    if (this.isExcludedByOnceCache(prop, path)) return;

    (this._deferred[prop.group!] ??= []).push(path);
  }

  /** @internal */
  private async collectMergeMetadata(prop: AnyProp, path: string): Promise<void> {
    if (!prop.isMerge?.()) return;
    if (this.isExcludedByPartialRequest()) return;

    const resetting = this.resetKeys.includes(path);

    if (prop instanceof ScrollProp && (this.isRenderingPartialComponent() || !prop.isDeferred())) {
      this._scroll[path] = { ...(await prop.metadata()), reset: resetting };
    }

    if (resetting) return;

    if (prop.isDeepMerge!()) {
      this._deepMerge.push(path);
    } else if (prop.isAppendsAtRoot!()) {
      this._merge.push(path);
    } else if (prop.isPrependsAtRoot!()) {
      this._prepend.push(path);
    } else {
      for (const p of prop.appendsAtPaths!) this._merge.push(`${path}.${p}`);
      for (const p of prop.prependsAtPaths!) this._prepend.push(`${path}.${p}`);
    }

    for (const ms of prop.matchOn ?? []) this._matchOn.push(`${path}.${ms}`);
  }

  /** @internal */
  private collectLiveMetadata(prop: AnyProp, path: string): void {
    if (prop.isLive?.()) this._live[path] = prop.liveMetadata!();
  }

  /** @internal */
  private collectOnceMetadata(prop: AnyProp, path: string): void {
    if (!prop.isOnce?.()) return;
    if (this.isExcludedByPartialRequest()) return;

    const onceKey = String(prop.onceKey ?? path);
    const expiresAt = prop.expiresAt!();
    this._once[onceKey] = { prop: path, ...(expiresAt != null ? { expiresAt } : {}) };
  }

  /** @internal */
  private isRenderingPartialComponent(): boolean {
    return this._partialComponent;
  }

  /** @internal */
  private isWaitsForPartialReload(prop: AnyProp): boolean {
    return (
      (prop instanceof IgnoreOnFirstLoadProp || !!prop.isDeferred?.()) &&
      !this.isRenderingPartialComponent()
    );
  }

  /** @internal */
  private isExcludedByOnceCache(prop: AnyProp, path: string): boolean {
    if (!prop.isOnce?.()) return false;
    if (prop.isFresh?.()) return false;
    if (this.isRenderingPartialComponent()) return false;

    const onceKey = String(prop.onceKey ?? path);
    return this.exceptOnceKeys.includes(onceKey);
  }

  /** @internal */
  private isExcludedByPartialRequest(): boolean {
    return this._filter != null && !this._filter.isSelected(this.path);
  }
}
InertiaRails.PropsResolver = PropsResolver;

/** @noRailsEquivalent PERMANENT */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}
