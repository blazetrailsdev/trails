import {
  cattrAccessor,
  extractOptionsBang,
  isPlainObject,
  isPresent,
  TopLevel,
} from "@blazetrails/activesupport";
import { expandCacheKey } from "@blazetrails/activesupport/cache";
import { constSet } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { ControllerLike } from "@blazetrails/actionview";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { CollectionRenderer, EnumerableCompat } from "./collection-renderer.js";
import { Jbuilder, type ElementBlock, type JbuilderOptions } from "./jbuilder.js";

type Options = Record<string, unknown> & {
  locals?: Record<string, unknown>;
  handlers?: string[];
  partial?: unknown;
  as?: string;
  collection?: unknown;
};

type Block = { call(value?: unknown): unknown }["call"];

interface CacheStore {
  read(key: string, options?: unknown): Promise<unknown> | unknown;
  write(key: string, value: unknown, options?: unknown): Promise<unknown> | unknown;
}

export interface ViewContext {
  controller: ControllerLike | null;
  lookupContext: ConstructorParameters<typeof CollectionRenderer>[0] | null;
  render(...args: unknown[]): unknown;
  combinedFragmentCacheKey?(key: unknown): unknown;
  cacheFragmentName?(key: unknown, options?: Record<string, unknown>): unknown;
}

/** @ts-expect-error TS2417: docs/porting/override-arity.md, "Override signature on the static side". */
export class JbuilderTemplate extends Jbuilder {
  static templateLookupOptions: { handlers: string[] } = { handlers: [":jbuilder"] };

  protected _context: ViewContext;
  protected _cachedRoot: string | null;

  protected constructor(context: ViewContext, options: JbuilderOptions | null = null) {
    if (options == null) {
      super();
    } else {
      super(options);
    }
    this._context = context;
    this._cachedRoot = null;
  }

  static override async new<T extends Jbuilder>(
    this: { prototype: T },
    ...args:
      | [ViewContext, (JbuilderOptions | null)?, ((json: T) => unknown)?]
      | [ViewContext, ((json: T) => unknown)?]
  ): Promise<T> {
    return await super.new<T>(...(args as never));
  }

  async partialBang(...args: unknown[]): Promise<unknown> {
    if (this._isActiveModel(args[0])) {
      return await this._renderActiveModelPartial(args[0]);
    } else {
      const options = { ...extractOptionsBang(args) } as Options;
      if (isPresent(args)) options.partial = args[0];
      return await this._renderPartialWithOptions(options);
    }
  }

  async cacheBang(...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const [key = null, options = {}] = args as [unknown?, Record<string, unknown>?];
    if (this._context.controller!.performCaching) {
      const value = await this._cacheFragmentFor(key, options, () =>
        this._scope(() => block!(this)),
      );

      return this.mergeBang(value);
    } else {
      return await block!();
    }
  }

  async cacheRootBang(...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const [key = null, options = {}] = args as [unknown?, Record<string, unknown>?];
    if (this._context.controller!.performCaching) {
      if (isPresent(this._attributes)) {
        throw new RuntimeError("cache_root! can't be used after JSON structures have been defined");
      }

      return (this._cachedRoot = (await this._cacheFragmentFor(["root", key], options, async () => {
        await block!();
        return this.targetBang();
      })) as string);
    } else {
      return await block!();
    }
  }

  async cacheIfBang(condition: unknown, ...args: unknown[]): Promise<unknown> {
    const block = args.at(-1) as Block;
    return condition != null && condition !== false ? await this.cacheBang(...args) : await block();
  }

  override targetBang(): string {
    return this._cachedRoot || super.targetBang();
  }

  override arrayBang<C>(collection: C, block: ElementBlock<C>): Promise<unknown>;
  override arrayBang(...args: unknown[]): Promise<unknown>;
  override async arrayBang(...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const collection = args.length > 0 ? args.shift() : Jbuilder.EMPTY_ARRAY;
    let options = args[0];

    if (this._isPartialOptions(options)) {
      options = { ...(options as Options) };
      (options as Options).collection = collection;
      return await this._renderPartialWithOptions(options as Options);
    } else {
      return await this._array(collection, args, block);
    }
  }

  override setBang(name: unknown, block: (json: this) => unknown): Promise<unknown>;
  override setBang<C>(name: unknown, collection: C, block: ElementBlock<C>): Promise<unknown>;
  override setBang(name: unknown, ...args: unknown[]): Promise<unknown>;
  override async setBang(name: unknown, ...args: unknown[]): Promise<unknown> {
    const block = typeof args.at(-1) === "function" ? (args.pop() as Block) : undefined;
    const object = args.length > 0 ? args.shift() : Jbuilder.BLANK;
    const options = args[0];

    if (this._isPartialOptions(options)) {
      return await this._setInlinePartial(name, object, { ...(options as Options) });
    } else {
      return await this._set(name, object, args, block);
    }
  }

  /** @internal */
  protected async _renderPartialWithOptions(options: Options): Promise<unknown> {
    if (options.locals == null) {
      const { partial: _p, as: _a, collection: _c, cached: _d, ...rest } = options;
      options.locals = rest;
    }
    options.handlers ??= JbuilderTemplate.templateLookupOptions.handlers;
    const as = options.as;

    if (as && "collection" in options) {
      let collection = options.collection ?? Jbuilder.EMPTY_ARRAY;
      delete options.collection;
      const partial = options.partial;
      delete options.partial;
      options.locals.json = this;
      if (rbObjRespondTo(collection, "count") && !rbObjRespondTo(collection, "size")) {
        collection = new EnumerableCompat(collection);
      }

      if (Object.hasOwn(options, "layout")) {
        throw new NotImplementedError(
          "The `:layout' option is not supported in collection rendering.",
        );
      }

      if (Object.hasOwn(options, "spacerTemplate")) {
        throw new NotImplementedError(
          "The `:spacer_template' option is not supported in collection rendering.",
        );
      }

      if (isPresent(collection)) {
        const results = await new CollectionRenderer(
          this._context.lookupContext!,
          options as ConstructorParameters<typeof CollectionRenderer>[1],
          (block) => this._scope(block),
        ).renderCollectionWithPartial(
          collection as Parameters<CollectionRenderer["renderCollectionWithPartial"]>[0],
          partial as string,
          this._context as never,
          null,
        );

        if (rbObjRespondTo(results, "body") && (results as { body: unknown }).body == null) {
          return await this._array();
        }
        return results;
      } else {
        return await this._array();
      }
    } else {
      options.locals.json = this;
      return await this._context.render(options);
    }
  }

  /** @internal */
  protected async _cacheFragmentFor(
    key: unknown,
    options: Record<string, unknown>,
    block: () => unknown,
  ): Promise<unknown> {
    key = this._cacheKey(key, options);
    return (
      (await this._readFragmentCache(key as string, options)) ||
      (await this._writeFragmentCache(key as string, options, block))
    );
  }

  /** @internal */
  protected async _readFragmentCache(
    key: string,
    options: Record<string, unknown> | null = null,
  ): Promise<unknown> {
    return await this._context.controller!.instrumentFragmentCache!("read_fragment", key, () =>
      (TopLevel.Trails!.cache as unknown as CacheStore).read(key, options),
    );
  }

  /** @internal */
  protected async _writeFragmentCache(
    key: string,
    options: Record<string, unknown> | null = null,
    block: () => unknown,
  ): Promise<unknown> {
    return await this._context.controller!.instrumentFragmentCache!(
      "write_fragment",
      key,
      async () => {
        const value = await block();
        await (TopLevel.Trails!.cache as unknown as CacheStore).write(key, value, options);
        return value;
      },
    );
  }

  /** @internal */
  protected _cacheKey(key: unknown, options: Record<string, unknown>): string {
    const nameOptions: Record<string, unknown> = {};
    for (const k of ["skipDigest", "virtualPath"])
      if (Object.hasOwn(options, k)) nameOptions[k] = options[k];
    key = this._fragmentNameWithDigest(key, nameOptions);

    if (rbObjRespondTo(this._context, "combinedFragmentCacheKey")) {
      key = this._context.combinedFragmentCacheKey!(key);
    } else if (isPlainObject(key)) {
      key = String(this.url_for(key)).split("://", 2).at(-1);
    }

    return expandCacheKey(key, "jbuilder");
  }

  /** @internal */
  protected _fragmentNameWithDigest(key: unknown, options: Record<string, unknown>): unknown {
    if (rbObjRespondTo(this._context, "cacheFragmentName")) {
      return this._context.cacheFragmentName!(key, options);
    } else {
      return key;
    }
  }

  /** @internal */
  protected _isPartialOptions(options: unknown): boolean {
    return isPlainObject(options) && "as" in options && "partial" in options;
  }

  /** @internal */
  protected _isActiveModel(object: unknown): boolean {
    return (
      object != null &&
      rbObjRespondTo(object.constructor, "modelName") &&
      rbObjRespondTo(object, "toPartialPath")
    );
  }

  /** @internal */
  protected async _setInlinePartial(
    name: unknown,
    object: unknown,
    options: Options,
  ): Promise<unknown> {
    let value: unknown;
    if (object == null) {
      value = Jbuilder.EMPTY_ARRAY;
    } else if (this._isCollection(object)) {
      value = await this._scope(async () => {
        options.collection = object;
        await this._renderPartialWithOptions(options);
      });
    } else {
      value = await this._scope(async () => {
        options[options.as!] = object;
        await this._renderPartialWithOptions(options);
      });
    }

    return this._setValue(name, value);
  }

  /** @internal */
  protected async _renderActiveModelPartial(object: unknown): Promise<unknown> {
    return await this._context.render(object, { json: this });
  }
}

export class JbuilderHandler {
  declare static defaultFormat: string;

  static {
    cattrAccessor.call(this, "defaultFormat");
    this.defaultFormat = ":json";
  }

  static call(template: { source: string }, source: string | null = null): string {
    source ??= template.source;
    return (
      `const __alreadyDefined = Object.hasOwn(localAssigns, "json"); ` +
      `const json = __alreadyDefined ? (localAssigns.json as Awaited<ReturnType<typeof TopLevel.JbuilderTemplate.new>>) : await TopLevel.JbuilderTemplate.new(this); ${source};\n` +
      `if (!__alreadyDefined) return json.targetBang();`
    );
  }
}

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    JbuilderTemplate: typeof JbuilderTemplate;
    JbuilderHandler: typeof JbuilderHandler;
  }
}

constSet(TopLevel, "JbuilderTemplate", JbuilderTemplate);
constSet(TopLevel, "JbuilderHandler", JbuilderHandler);
