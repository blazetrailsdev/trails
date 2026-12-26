import {
  dasherize,
  demodulize,
  HashWithIndifferentAccess,
  include,
  Notifications,
  type SafeBuffer,
  underscore,
} from "@blazetrails/activesupport";
import { Utils } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { block, fetch, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Kaminari } from "../namespaces.js";

export const PARAM_KEY_EXCEPT_LIST = Object.freeze([
  "authenticity_token",
  "commit",
  "utf8",
  "_method",
  "scriptName",
  "originalScriptName",
  "subdomain",
  "domain",
  "tldLength",
  "host",
  "port",
  "protocol",
  "anchor",
  "trailingSlash",
  "params",
  "pathParams",
]);

export type Locals = Record<string, unknown>;
export type Params = HashWithIndifferentAccess<unknown>;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a view context, or any object that answers for one. */
export type Template = any;

interface PartialTemplate {
  identifier: string;
  render(
    view: Template,
    locals: Locals,
    buffer: null,
    options: object,
    block: (...name: unknown[]) => unknown,
  ): Promise<string | SafeBuffer | null>;
}

export type PartialCache = Record<string, [keys: string[], template: PartialTemplate]>;
export type UrlCache = { urlTemplate?: string | false } & Record<
  string,
  string | false | undefined
>;

export interface TagOptions {
  params?: object | null;
  paramName?: string | null;
  theme?: string | null;
  viewsPrefix?: string | null;
  internalParams?: Params | null;
  internalUrlCache?: UrlCache | null;
  internalPartialCache?: PartialCache | null;
  [option: string]: unknown;
}

export class Tag {
  static readonly PAGE_PLACEHOLDER = String(
    10n ** 17n +
      BigInt(Math.floor(Math.random() * 9e8)) * 10n ** 9n +
      BigInt(Math.floor(Math.random() * 1e9)),
  );

  protected _template: Template;
  protected _theme: string | null;
  protected _viewsPrefix: string | null;
  protected _options: Locals;
  protected _paramName: string;
  protected _urlCache: UrlCache | null;
  protected _partialCache: PartialCache | null;
  protected _params: Params;

  constructor(
    template: Template,
    {
      params = null,
      paramName = null,
      theme = null,
      viewsPrefix = null,
      internalParams = null,
      internalUrlCache = null,
      internalPartialCache = null,
      ...options
    }: TagOptions = {},
  ) {
    this._template = template;
    this._theme = theme;
    this._viewsPrefix = viewsPrefix;
    this._options = options;
    this._paramName = paramName ?? Kaminari.config().paramName;
    this._urlCache = internalUrlCache;
    this._partialCache = internalPartialCache;

    if (internalParams) {
      this._params = internalParams;
    } else {
      this._params = template.params;
      this._params = rbObjRespondTo(this._params, "toUnsafeH")
        ? (this._params as unknown as { toUnsafeH(): Params }).toUnsafeH()
        : new HashWithIndifferentAccess(this._params);
      this._params.exceptBang(...PARAM_KEY_EXCEPT_LIST);
      if (params) this._params.mergeBang(params as Locals);
    }
  }

  toString(locals: Locals = {}): Promise<string | SafeBuffer | null> | string {
    let formats: string[] = rbObjRespondTo(this._template, "formats")
      ? this._template.formats
      : rbFArray(hashAref(this._template.params, "format"));
    if (
      this._partialCache &&
      formats.includes(":html") &&
      rbObjRespondTo(this._template, "lookupContext")
    ) {
      return this.renderCachedPartial({ ...this._options, ...locals });
    } else {
      if (!formats.includes(":html")) formats = [...formats, ":html"];
      return this._template.render({
        partial: this.partialPath(),
        locals: { ...this._options, ...locals },
        formats,
      });
    }
  }

  pageUrlFor(page: unknown): string {
    return this._urlCache ? this.cachedPageUrlFor(Number(toI(page))) : this.generatePageUrl(page);
  }

  /** @internal */
  private renderCachedPartial(locals: Locals): Promise<string | SafeBuffer | null> {
    const path = this.partialPath();
    const keys = Object.keys(locals);
    const [cachedKeys, cachedTemplate] = this._partialCache![path] ?? [];
    let template = cachedTemplate;
    if (!(template && cachedKeys.join() === keys.join())) {
      const lookupContext = this._template.lookupContext;
      template = (
        rbObjRespondTo(lookupContext, "findBang")
          ? lookupContext.findBang(path, [], true, keys)
          : lookupContext.find(path, [], true, keys)
      ) as PartialTemplate;
      this._partialCache![path] = [keys, template];
    }

    return Notifications.instrument(
      "render_partial.action_view",
      { identifier: template.identifier, layout: null, locals },
      () =>
        template.render(this._template, locals, null, {}, (...name) =>
          this._template._layoutFor(...name),
        ),
    );
  }

  /** @internal */
  private generatePageUrl(page: unknown): string {
    const params = this.paramsFor(page).toHash() as Locals;
    params.onlyPath = true;
    if (this._options.format != null && this._options.format !== false)
      params.format = this._options.format;
    return this._template.urlFor(params);
  }

  /** @internal */
  private cachedPageUrlFor(page: number): string {
    return fetch(
      this._urlCache!,
      String(page),
      block(() => {
        const urlTemplate = this._urlCache!.urlTemplate;
        if (urlTemplate && page > 1) {
          return (this._urlCache![page] = urlTemplate.replace(Tag.PAGE_PLACEHOLDER, String(page)));
        } else {
          const url = this.generatePageUrl(page);
          if (urlTemplate == null && page > 1) this.buildUrlTemplate(page, url);
          return (this._urlCache![page] = url);
        }
      }),
    ) as string;
  }

  /** @internal */
  private buildUrlTemplate(page: number, url: string): void {
    let urlTemplate: string | null;
    try {
      urlTemplate = this.generatePageUrl(Tag.PAGE_PLACEHOLDER);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      urlTemplate = null;
    }
    this._urlCache!.urlTemplate =
      urlTemplate != null &&
      urlTemplate.split(Tag.PAGE_PLACEHOLDER).length - 1 === 1 &&
      urlTemplate.replace(Tag.PAGE_PLACEHOLDER, String(page)) === url
        ? urlTemplate
        : false;
  }

  /** @internal */
  private paramsFor(page: unknown): Params {
    if (this._paramName === "page" || !this._paramName.includes("[")) {
      const pageVal = !Kaminari.config().paramsOnFirstPage && Number(toI(page)) <= 1 ? null : page;
      this._params.set(this._paramName, pageVal);
      return this._params;
    } else {
      let pageParams = Utils.parseNestedQuery(
        `${this._paramName}=${rbObjAsString(page)}`,
      ) as unknown as Params;
      pageParams = this._params.deepMerge(pageParams);

      if (!Kaminari.config().paramsOnFirstPage && Number(toI(page)) <= 1) {
        const names = this._paramName.match(/[\w.]+/g)!;
        names
          .slice(0, -1)
          .reduce((h, k) => h.get(k) as Params, pageParams)
          .set(names.at(-1)!, null);
      }

      return pageParams;
    }
  }

  /** @internal */
  partialPath(): string {
    return `${this._viewsPrefix ?? ""}/kaminari/${this._theme ?? ""}/${dasherize(underscore(demodulize(rbModName(this.constructor)!)))}`.replaceAll(
      "//",
      "/",
    );
  }
}

export interface Link {
  page(): unknown;
  url(): string;
  toString(locals?: Locals): Promise<string | SafeBuffer | null> | string;
}

type LinkHost = Tag & Link;

export const Link = {
  page(): unknown {
    throw new RuntimeError("Override page with the actual page value to be a Page.");
  },

  url(this: LinkHost): string {
    return this.pageUrlFor(this.page());
  },

  toString(this: LinkHost, locals: Locals = {}): Promise<string | SafeBuffer | null> | string {
    locals.url = this.url();
    return rbCallSuper(this, Link.toString, locals) as Promise<SafeBuffer>;
  },
};

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Page extends Link {}
export class Page extends Tag {
  static {
    include(this, Link);
  }

  page(): unknown {
    return this._options.page;
  }

  override toString(locals: Locals = {}): Promise<string | SafeBuffer | null> | string {
    locals.page = this.page();
    return Link.toString.call(this, locals);
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface FirstPage extends Link {}
export class FirstPage extends Tag {
  static {
    include(this, Link);
  }

  page(): number {
    return 1;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface LastPage extends Link {}
export class LastPage extends Tag {
  static {
    include(this, Link);
  }

  page(): unknown {
    return this._options.totalPages;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface PrevPage extends Link {}
export class PrevPage extends Tag {
  static {
    include(this, Link);
  }

  constructor(
    template: Template,
    {
      params = {},
      paramName = null,
      theme = null,
      viewsPrefix = null,
      ...options
    }: TagOptions = {},
  ) {
    if (params && rbObjRespondTo(params, "toUnsafeH")) {
      Kaminari.deprecator().warn("Explicitly passing params to helpers could be omitted.");
      params = (params as { toUnsafeH(): object }).toUnsafeH();
    }

    super(template, { params, paramName, theme, viewsPrefix, ...options });
  }

  page(): number {
    return Number(toI(this._options.currentPage)) - 1;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface NextPage extends Link {}
export class NextPage extends Tag {
  static {
    include(this, Link);
  }

  constructor(
    template: Template,
    {
      params = {},
      paramName = null,
      theme = null,
      viewsPrefix = null,
      ...options
    }: TagOptions = {},
  ) {
    if (params && rbObjRespondTo(params, "toUnsafeH")) {
      Kaminari.deprecator().warn("Explicitly passing params to helpers could be omitted.");
      params = (params as { toUnsafeH(): object }).toUnsafeH();
    }

    super(template, { params, paramName, theme, viewsPrefix, ...options });
  }

  page(): number {
    return Number(toI(this._options.currentPage)) + 1;
  }
}

export class Gap extends Tag {}
