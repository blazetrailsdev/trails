import { isPlainObject, slice } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { constDefined, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { rbObjAsString, rbObjRespondTo, rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { InertiaRails } from "./namespaces.js";

export class MissingMetadataAdapterError extends StandardError {}

export interface ScrollMetadataProps {
  pageName: string;
  previousPage: unknown;
  nextPage: unknown;
  currentPage: unknown;
}

const KEYWORDS = ["pageName", "previousPage", "nextPage", "currentPage"] as const;

export class Props {
  /** @internal */
  private _pageName: string;
  /** @internal */
  private _previousPage: unknown;
  /** @internal */
  private _nextPage: unknown;
  /** @internal */
  private _currentPage: unknown;

  constructor(options: Partial<ScrollMetadataProps>) {
    const missing = KEYWORDS.filter((key) => !Object.hasOwn(options, key));
    if (missing.length > 0) {
      throw new ArgumentError(
        `missing keyword${missing.length > 1 ? "s" : ""}: ${missing.map((key) => `:${key}`).join(", ")}`,
      );
    }
    this._pageName = options.pageName!;
    this._previousPage = options.previousPage;
    this._nextPage = options.nextPage;
    this._currentPage = options.currentPage;
  }

  asJson(_options: unknown = null): ScrollMetadataProps {
    return {
      pageName: this._pageName,
      previousPage: this._previousPage ?? null,
      nextPage: this._nextPage ?? null,
      currentPage: this._currentPage ?? null,
    };
  }
}

export interface MetadataAdapter {
  isMatch(metadata: unknown): boolean;
  call(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    metadata: any,
    options?: Record<string, unknown>,
  ): ScrollMetadataProps | Promise<ScrollMetadataProps>;
}

interface KaminariPage {
  prevPage(): unknown;
  nextPage(): unknown;
  currentPage(): unknown;
}

export class KaminariAdapter implements MetadataAdapter {
  isMatch(metadata: unknown): boolean {
    return (
      constDefined(TopLevel, "Kaminari") &&
      rbObjIsKindOf(metadata, constGet(Object, "Kaminari::PageScopeMethods"))
    );
  }

  async call(
    metadata: KaminariPage,
    _options: Record<string, unknown> = {},
  ): Promise<ScrollMetadataProps> {
    const Kaminari = constGet(TopLevel, "Kaminari") as {
      config(): { paramName: string | null };
    };
    return {
      pageName: rbObjAsString(Kaminari.config().paramName ?? "page"),
      previousPage: await metadata.prevPage(),
      nextPage: await metadata.nextPage(),
      currentPage: await metadata.currentPage(),
    };
  }
}

interface PagyPage {
  vars?: Record<string, unknown>;
  options: Record<string, unknown>;
  prev?: unknown;
  previous?: unknown;
  next: unknown;
  page: unknown;
}

export class PagyAdapter implements MetadataAdapter {
  isMatch(metadata: unknown): boolean {
    return constDefined(TopLevel, "Pagy") && rbObjIsKindOf(metadata, constGet(TopLevel, "Pagy"));
  }

  call(metadata: PagyPage, _options: Record<string, unknown> = {}): ScrollMetadataProps {
    const pageName = rbObjRespondTo(metadata, "vars")
      ? fetch(metadata.vars!, "pageParam")
      : metadata.options.pageKey;
    return {
      pageName: rbObjAsString(pageName),
      previousPage: rtest(metadata.prev) ? metadata.prev : metadata.previous,
      nextPage: metadata.next,
      currentPage: metadata.page,
    };
  }
}

export class HashAdapter implements MetadataAdapter {
  isMatch(metadata: unknown): boolean {
    return metadata instanceof Map || isPlainObject(metadata);
  }

  call(
    metadata: Record<string, unknown>,
    _options: Record<string, unknown> = {},
  ): ScrollMetadataProps {
    return {
      pageName: fetch(metadata, "pageName") as string,
      previousPage: fetch(metadata, "previousPage"),
      nextPage: fetch(metadata, "nextPage"),
      currentPage: fetch(metadata, "currentPage"),
    };
  }
}

export const ScrollMetadata = {
  name: "InertiaRails::ScrollMetadata",
  adapters: [KaminariAdapter, PagyAdapter, HashAdapter].map(
    (adapter): MetadataAdapter => new adapter(),
  ),

  async extract(
    metadata: unknown,
    options: Record<string, unknown> = {},
  ): Promise<ScrollMetadataProps> {
    const overrides = slice(options, ...KEYWORDS) as Partial<ScrollMetadataProps>;

    for (const adapter of this.adapters) {
      if (!adapter.isMatch(metadata)) continue;

      return new Props(Object.assign(await adapter.call(metadata, options), overrides)).asJson();
    }

    try {
      return new Props(overrides).asJson();
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      throw new MissingMetadataAdapterError(
        `No ScrollMetadata adapter found for ${rbObjAsString(metadata)}`,
      );
    }
  },

  registerAdapter(adapter: new () => MetadataAdapter): void {
    this.adapters.unshift(new adapter());
  },

  Props,
  KaminariAdapter,
  PagyAdapter,
  HashAdapter,
  MissingMetadataAdapterError,
};
InertiaRails.ScrollMetadata = ScrollMetadata;
