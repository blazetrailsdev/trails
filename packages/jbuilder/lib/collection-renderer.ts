/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- the names SimpleDelegator forwards to the wrapped collection (collection_renderer.rb:9, :51); the interface merge is how they surface on the type side. */
import { CollectionRenderer as ActionViewCollectionRenderer } from "@blazetrails/actionview/renderer/collection-renderer";
import type { RenderedTemplate } from "@blazetrails/actionview";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { include } from "@blazetrails/ruby-compat/include";
import type { Jbuilder } from "./jbuilder.js";

type Scope = (block: () => unknown) => Promise<unknown>;
type IterationVariables = unknown[];
type EachWithInfo = {
  eachWithInfo(
    blk: (object: unknown, info: IterationVariables) => Promise<unknown>,
  ): Promise<unknown>;
};
type ViewContext = Parameters<ActionViewCollectionRenderer["renderCollectionWithPartial"]>[2];
type RenderableTemplate = Parameters<ActionViewCollectionRenderer["buildRenderedTemplate"]>[1];
type RenderOptions = ConstructorParameters<typeof ActionViewCollectionRenderer>[1];
type LookupContext = ConstructorParameters<typeof ActionViewCollectionRenderer>[0];
type CollectionIterator = Parameters<ActionViewCollectionRenderer["collectionWithTemplate"]>[3];

export class ScopedIterator extends SimpleDelegator {
  private _scope: Scope;

  constructor(obj: unknown, scope: Scope) {
    super(obj);
    this._scope = scope;
  }

  async eachWithInfo(
    block: (object: unknown, info: IterationVariables) => Promise<unknown>,
  ): Promise<unknown> {
    return await (this.__getobj__() as EachWithInfo).eachWithInfo(
      async (object, info) => await this._scope(() => block(object, info)),
    );
  }
}
include(ScopedIterator, Enumerable);

export interface CollectionRenderer {
  readonly options: RenderOptions & { locals: Record<string, unknown> };
}

export class CollectionRenderer extends ActionViewCollectionRenderer {
  private _scope: Scope;

  constructor(lookupContext: LookupContext, options: RenderOptions, scope: Scope) {
    super(lookupContext, options);
    this._scope = scope;
  }

  /** @internal */
  override buildRenderedTemplate(
    content:
      | Parameters<ActionViewCollectionRenderer["buildRenderedTemplate"]>[0]
      | null
      | undefined,
    template: RenderableTemplate,
  ): RenderedTemplate {
    return super.buildRenderedTemplate(
      (content || this.json().attributesBang()) as Parameters<
        ActionViewCollectionRenderer["buildRenderedTemplate"]
      >[0],
      template,
    );
  }

  /** @internal */
  protected override buildRenderedCollection(
    templates: RenderedTemplate[],
    _spacer: RenderedTemplate,
  ): ReturnType<ActionViewCollectionRenderer["buildRenderedCollection"]> {
    return this.json().mergeBang(templates.map((t) => t.body)) as never;
  }

  /** @internal */
  private json(): Jbuilder {
    return this.options.locals["json"] as Jbuilder;
  }

  /**
   * @internal
   * @missingRailsName scope — PERMANENT
   */
  protected override async collectionWithTemplate(
    view: ViewContext,
    template: RenderableTemplate | null,
    layout: RenderableTemplate | null,
    collection: CollectionIterator,
  ): Promise<RenderedTemplate[]> {
    return super.collectionWithTemplate(
      view,
      template,
      layout,
      new ScopedIterator(collection, this._scope) as unknown as CollectionIterator,
    );
  }
}

export class EnumerableCompat extends SimpleDelegator {
  size(...args: unknown[]): unknown {
    return (this.__getobj__() as { count(...a: unknown[]): unknown }).count(...args);
  }
}
