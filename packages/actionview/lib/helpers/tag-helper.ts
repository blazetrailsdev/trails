import { toH, aryJoin } from "@blazetrails/ruby-compat/array";
import {
  SafeBuffer,
  htmlSafe,
  htmlEscapeOnce,
  xmlNameEscape,
  extractOptionsBang,
  CodeGenerator,
  ActiveSupportJSON,
  indexWith,
  isBlank,
  isPlainObject,
  isPresent,
  unwrappedHtmlEscape,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { eachPair, Hash } from "@blazetrails/ruby-compat/hash";
import { isNil, rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { CaptureHelper, capture, type CaptureHelperHost } from "./capture-helper.js";
import { OutputSafetyHelper, safeJoin } from "./output-safety-helper.js";

export interface TagHelperHost extends CaptureHelperHost {
  /** @internal */
  _tagBuilder?: TagBuilder;
}

type TagBlock = (tagBuilder: TagBuilder) => unknown;

const __FILE__ = import.meta.url;
const __LINE__ = 0;

const BOOLEAN_ATTRIBUTES = new Set([
  "allowfullscreen",
  "allowpaymentrequest",
  "async",
  "autofocus",
  "autoplay",
  "checked",
  "compact",
  "controls",
  "declare",
  "default",
  "defaultchecked",
  "defaultmuted",
  "defaultselected",
  "defer",
  "disabled",
  "enabled",
  "formnovalidate",
  "hidden",
  "indeterminate",
  "inert",
  "ismap",
  "itemscope",
  "loop",
  "multiple",
  "muted",
  "nohref",
  "nomodule",
  "noresize",
  "noshade",
  "novalidate",
  "nowrap",
  "open",
  "pauseonexit",
  "playsinline",
  "readonly",
  "required",
  "reversed",
  "scoped",
  "seamless",
  "selected",
  "sortable",
  "truespeed",
  "typemustmatch",
  "visible",
]);

// prettier-ignore
type HtmlAttributeName =
  | "abbr" | "accept" | "accept-charset" | "accesskey" | "action" | "align" | "allowfullscreen"
  | "allowpaymentrequest" | "alt" | "async" | "autofocus" | "autoplay" | "axis" | "border"
  | "cellpadding" | "cellspacing" | "char" | "charoff" | "charset" | "checked" | "cite" | "class"
  | "clear" | "color" | "cols" | "colspan" | "compact" | "contenteditable" | "controls" | "coords"
  | "datetime" | "declare" | "default" | "defaultchecked" | "defaultmuted" | "defaultselected"
  | "defer" | "dir" | "disabled" | "enabled" | "enctype" | "for" | "formnovalidate" | "frame"
  | "headers" | "height" | "hidden" | "href" | "hreflang" | "hspace" | "id" | "indeterminate"
  | "inert" | "ismap" | "itemscope" | "label" | "lang" | "longdesc" | "loop" | "loopcount"
  | "loopend" | "loopstart" | "maxlength" | "media" | "method" | "multiple" | "muted" | "name"
  | "nohref" | "nomodule" | "noresize" | "noshade" | "novalidate" | "nowrap" | "open"
  | "pauseonexit" | "playsinline" | "poster" | "preload" | "prompt" | "readonly" | "rel"
  | "required" | "rev" | "reversed" | "rows" | "rowspan" | "rules" | "scope" | "scoped"
  | "seamless" | "selected" | "shape" | "size" | "sortable" | "span" | "src" | "start" | "style"
  | "summary" | "tabindex" | "target" | "title" | "truespeed" | "type" | "typemustmatch"
  | "usemap" | "valign" | "value" | "visible" | "vspace" | "width" | "xml:lang";

export type HtmlAttributes = { [name in HtmlAttributeName]?: unknown } & {
  data?: unknown;
  aria?: unknown;
  [name: string]: unknown;
};

const ARIA_PREFIXES = new Set(["aria"]);
const DATA_PREFIXES = new Set(["data"]);

const TAG_TYPES = Object.create(null) as Record<string, string>;
Object.assign(TAG_TYPES, indexWith([...BOOLEAN_ATTRIBUTES], "boolean"));
Object.assign(TAG_TYPES, indexWith([...DATA_PREFIXES], "data"));
Object.assign(TAG_TYPES, indexWith([...ARIA_PREFIXES], "aria"));
Object.freeze(TAG_TYPES);

const PRE_CONTENT_STRINGS: Record<string, string> = {
  textarea: "\n",
};

/** @perf 1.8x — PERMANENT */
const _HUMPED_KEY = /^[a-z][^A-Z]*[A-Z]/;

/** @internal */
function ensureValidHtml5TagName(name: string): void {
  if (!/^[a-zA-Z][a-zA-Z0-9\-:.]*$/.test(name)) {
    throw new ArgumentError(`Invalid HTML5 tag name: ${rbInspect(name)}`);
  }
}

// prettier-ignore
const SVG_CAMELCASE_ELEMENTS: ReadonlySet<string> = new Set([
  "altGlyph", "altGlyphDef", "altGlyphItem", "animateColor", "animateMotion", "animateTransform",
  "clipPath", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite", "feConvolveMatrix",
  "feDiffuseLighting", "feDisplacementMap", "feDistantLight", "feDropShadow", "feFlood", "feFuncA",
  "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur", "feImage", "feMerge", "feMergeNode",
  "feMorphology", "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight", "feTile",
  "feTurbulence", "foreignObject", "glyphRef", "linearGradient", "radialGradient", "textPath",
]);

function dasherize(str: string): string {
  return str.replaceAll("_", "-");
}

/** @internal */
export function buildTagValues(...args: unknown[]): Array<string | SafeBuffer> {
  const tagValues: Array<string | SafeBuffer> = [];

  for (const tagValue of args) {
    if (isPlainObject(tagValue) || tagValue instanceof Hash) {
      eachPair(tagValue, (key: string, val: unknown) => {
        if (val != null && val !== false && isPresent(key)) tagValues.push(rbObjAsString(key));
      });
    } else if (Array.isArray(tagValue)) {
      tagValues.push(...buildTagValues(...tagValue));
    } else {
      if (isPresent(tagValue)) {
        tagValues.push(tagValue instanceof SafeBuffer ? tagValue : rbObjAsString(tagValue));
      }
    }
  }

  return tagValues;
}

export function tag(this: TagHelperHost): ElementTagBuilder;
export function tag(
  this: TagHelperHost,
  name: string,
  options?: HtmlAttributes | Hash<unknown, unknown> | null,
  open?: boolean,
  escape?: boolean,
): SafeBuffer;
export function tag(
  this: TagHelperHost,
  name?: string,
  options?: HtmlAttributes | Hash<unknown, unknown> | null,
  open?: boolean,
  escape?: boolean,
): SafeBuffer | TagBuilder;
export function tag(
  this: TagHelperHost,
  name?: string,
  options?: HtmlAttributes | Hash<unknown, unknown> | null,
  open?: boolean,
  escape?: boolean,
): SafeBuffer | TagBuilder {
  if (name === undefined) {
    return tagBuilder.call(this);
  }
  ensureValidHtml5TagName(name);
  if (escape === undefined) escape = true;
  const opts = options ? (tagBuilder.call(this).tagOptions(options, escape) ?? "") : "";
  const suffix = open ? ">" : " />";
  return htmlSafe(`<${name}${opts}${suffix}`);
}

export function contentTag(
  this: TagHelperHost,
  name: string,
  contentOrOptionsWithBlock: unknown,
  options: HtmlAttributes | Hash<string, unknown> | null | undefined,
  escape: boolean | undefined,
  block: () => unknown,
): Promise<SafeBuffer>;
export function contentTag(
  this: TagHelperHost,
  name: string,
  contentOrOptionsWithBlock: unknown,
  options: HtmlAttributes | Hash<string, unknown> | null | undefined,
  escape: boolean | undefined,
  block: (() => unknown) | undefined,
): SafeBuffer | Promise<SafeBuffer>;
export function contentTag(
  this: TagHelperHost,
  name: string,
  contentOrOptionsWithBlock?: unknown,
  options?: HtmlAttributes | Hash<string, unknown> | null,
  escape?: boolean,
  block?: undefined,
): SafeBuffer;
export function contentTag(
  this: TagHelperHost,
  name: string,
  contentOrOptionsWithBlock?: unknown,
  options?: HtmlAttributes | Hash<string, unknown> | null,
  escape?: boolean,
  block?: () => unknown,
): SafeBuffer | Promise<SafeBuffer> {
  ensureValidHtml5TagName(name);
  if (escape === undefined) escape = true;

  if (block) {
    if (isPlainObject(contentOrOptionsWithBlock) || contentOrOptionsWithBlock instanceof Hash) {
      options = contentOrOptionsWithBlock as Record<string, unknown> | Hash<string, unknown>;
    }
    return (async () =>
      tagBuilder
        .call(this)
        .contentTagString(name, await capture.call(this, block), options, escape))();
  }

  return tagBuilder.call(this).contentTagString(name, contentOrOptionsWithBlock, options, escape);
}

export function tokenList(...args: unknown[]): SafeBuffer {
  const tokens = [
    ...new Set(
      buildTagValues(...args)
        .flatMap((value) => {
          const unescaped = rbObjAsString(value)
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");
          return unescaped.split(/\s+/);
        })
        .filter((v) => v !== ""),
    ),
  ];

  return safeJoin(tokens, " ");
}

export const classNames = tokenList;

export function cdataSection(content: unknown): SafeBuffer {
  const str = rbObjAsString(content);
  const splitted = str.replace(/\]\]>/g, "]]]]><![CDATA[>");
  return htmlSafe(`<![CDATA[${splitted}]]>`);
}

export function escapeOnce(html: string): SafeBuffer {
  return htmlEscapeOnce(html);
}

type TagElementName =
  | "area"
  | "base"
  | "br"
  | "col"
  | "embed"
  | "hr"
  | "img"
  | "input"
  | "keygen"
  | "link"
  | "meta"
  | "source"
  | "track"
  | "wbr"
  | "animate"
  | "animateMotion"
  | "animateTransform"
  | "circle"
  | "ellipse"
  | "line"
  | "path"
  | "polygon"
  | "polyline"
  | "rect"
  | "set"
  | "stop"
  | "use"
  | "view"
  | "a"
  | "abbr"
  | "address"
  | "article"
  | "aside"
  | "audio"
  | "b"
  | "bdi"
  | "bdo"
  | "blockquote"
  | "body"
  | "button"
  | "canvas"
  | "caption"
  | "cite"
  | "code"
  | "colgroup"
  | "data"
  | "datalist"
  | "dd"
  | "del"
  | "details"
  | "dfn"
  | "dialog"
  | "div"
  | "dl"
  | "dt"
  | "em"
  | "fieldset"
  | "figcaption"
  | "figure"
  | "footer"
  | "form"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "head"
  | "header"
  | "hgroup"
  | "html"
  | "i"
  | "iframe"
  | "ins"
  | "kbd"
  | "label"
  | "legend"
  | "li"
  | "main"
  | "map"
  | "mark"
  | "menu"
  | "meter"
  | "nav"
  | "noscript"
  | "object"
  | "ol"
  | "optgroup"
  | "option"
  | "output"
  | "p"
  | "picture"
  | "portal"
  | "pre"
  | "progress"
  | "q"
  | "rp"
  | "rt"
  | "ruby"
  | "s"
  | "samp"
  | "script"
  | "search"
  | "section"
  | "select"
  | "slot"
  | "small"
  | "span"
  | "strong"
  | "style"
  | "sub"
  | "summary"
  | "sup"
  | "table"
  | "tbody"
  | "td"
  | "template"
  | "textarea"
  | "tfoot"
  | "th"
  | "thead"
  | "time"
  | "title"
  | "tr"
  | "u"
  | "ul"
  | "var"
  | "video";

export type TagElementOptions = { escape?: boolean | null } & HtmlAttributes;

type TagElementContent<C> = C & (C extends Record<string, unknown> ? TagElementOptions : unknown);

export type TagElement = {
  (block: (tagBuilder: TagBuilder) => unknown): Promise<SafeBuffer>;
  (options: TagElementOptions, block: (tagBuilder: TagBuilder) => unknown): Promise<SafeBuffer>;
  <C>(
    content: TagElementContent<C>,
    block: (tagBuilder: TagBuilder) => unknown,
  ): Promise<SafeBuffer>;
  (
    content: unknown,
    options: TagElementOptions | Hash<unknown, unknown> | undefined,
    block: (tagBuilder: TagBuilder) => unknown,
  ): Promise<SafeBuffer>;
  (options?: TagElementOptions, block?: (tagBuilder: TagBuilder) => unknown): SafeBuffer;
  <C>(content: TagElementContent<C>, block?: (tagBuilder: TagBuilder) => unknown): SafeBuffer;
  <C>(
    content: TagElementContent<C>,
    options?: TagElementOptions | Hash<unknown, unknown>,
    block?: (tagBuilder: TagBuilder) => unknown,
  ): SafeBuffer;
};

type ElementTagBuilder = TagBuilder & Record<TagElementName, TagElement>;

export class TagBuilder {
  static defineElement(
    name: string,
    { codeGenerator, methodName = name }: { codeGenerator: CodeGenerator; methodName?: string },
  ): void {
    if (name in this.prototype) return;

    codeGenerator.classEval((batch) => {
      batch.push((mod) => {
        Object.defineProperty(mod, methodName, {
          writable: true,
          configurable: true,
          value(this: TagBuilder, ...args: unknown[]): SafeBuffer | Promise<SafeBuffer> {
            const block = (typeof args[args.length - 1] === "function" ? args.pop() : undefined) as
              TagBlock | undefined;
            const { escape = true, ...options } = extractOptionsBang(args);
            const [content = null] = args;
            return this.tagString(name, content, options, { escape: escape as boolean, block });
          },
        });
      });
    });
  }

  static defineVoidElement(
    name: string,
    { codeGenerator, methodName = name }: { codeGenerator: CodeGenerator; methodName?: string },
  ): void {
    codeGenerator.classEval((batch) => {
      batch.push((mod) => {
        Object.defineProperty(mod, methodName, {
          writable: true,
          configurable: true,
          value(this: TagBuilder, ...args: unknown[]): SafeBuffer | Promise<SafeBuffer> {
            if (typeof args[args.length - 1] === "function") args.pop();
            const { escape = true, ...options } = extractOptionsBang(args);
            if (args.length > 0) {
              throw new ArgumentError(
                `wrong number of arguments (given ${args.length}, expected 0)`,
              );
            }
            return this.selfClosingTagString(name, options, escape as boolean, ">");
          },
        });
      });
    });
  }

  static defineSelfClosingElement(
    name: string,
    { codeGenerator, methodName = name }: { codeGenerator: CodeGenerator; methodName?: string },
  ): void {
    codeGenerator.classEval((batch) => {
      batch.push((mod) => {
        Object.defineProperty(mod, methodName, {
          writable: true,
          configurable: true,
          value(this: TagBuilder, ...args: unknown[]): SafeBuffer | Promise<SafeBuffer> {
            const block = (typeof args[args.length - 1] === "function" ? args.pop() : undefined) as
              TagBlock | undefined;
            const { escape = true, ...options } = extractOptionsBang(args);
            const [content = null] = args;
            if ((content != null && content !== false) || block) {
              return this.tagString(name, content, options, { escape: escape as boolean, block });
            } else {
              return this.selfClosingTagString(name, options, escape as boolean);
            }
          },
        });
      });
    });
  }

  static {
    CodeGenerator.batch(this, __FILE__, __LINE__, (codeGenerator) => {
      this.defineVoidElement("area", { codeGenerator });
      this.defineVoidElement("base", { codeGenerator });
      this.defineVoidElement("br", { codeGenerator });
      this.defineVoidElement("col", { codeGenerator });
      this.defineVoidElement("embed", { codeGenerator });
      this.defineVoidElement("hr", { codeGenerator });
      this.defineVoidElement("img", { codeGenerator });
      this.defineVoidElement("input", { codeGenerator });
      this.defineVoidElement("keygen", { codeGenerator });
      this.defineVoidElement("link", { codeGenerator });
      this.defineVoidElement("meta", { codeGenerator });
      this.defineVoidElement("source", { codeGenerator });
      this.defineVoidElement("track", { codeGenerator });
      this.defineVoidElement("wbr", { codeGenerator });
      this.defineSelfClosingElement("animate", { codeGenerator });
      this.defineSelfClosingElement("animateMotion", {
        codeGenerator,
        methodName: "animateMotion",
      });
      this.defineSelfClosingElement("animateTransform", {
        codeGenerator,
        methodName: "animateTransform",
      });
      this.defineSelfClosingElement("circle", { codeGenerator });
      this.defineSelfClosingElement("ellipse", { codeGenerator });
      this.defineSelfClosingElement("line", { codeGenerator });
      this.defineSelfClosingElement("path", { codeGenerator });
      this.defineSelfClosingElement("polygon", { codeGenerator });
      this.defineSelfClosingElement("polyline", { codeGenerator });
      this.defineSelfClosingElement("rect", { codeGenerator });
      this.defineSelfClosingElement("set", { codeGenerator });
      this.defineSelfClosingElement("stop", { codeGenerator });
      this.defineSelfClosingElement("use", { codeGenerator });
      this.defineSelfClosingElement("view", { codeGenerator });
      this.defineElement("a", { codeGenerator });
      this.defineElement("abbr", { codeGenerator });
      this.defineElement("address", { codeGenerator });
      this.defineElement("article", { codeGenerator });
      this.defineElement("aside", { codeGenerator });
      this.defineElement("audio", { codeGenerator });
      this.defineElement("b", { codeGenerator });
      this.defineElement("bdi", { codeGenerator });
      this.defineElement("bdo", { codeGenerator });
      this.defineElement("blockquote", { codeGenerator });
      this.defineElement("body", { codeGenerator });
      this.defineElement("button", { codeGenerator });
      this.defineElement("canvas", { codeGenerator });
      this.defineElement("caption", { codeGenerator });
      this.defineElement("cite", { codeGenerator });
      this.defineElement("code", { codeGenerator });
      this.defineElement("colgroup", { codeGenerator });
      this.defineElement("data", { codeGenerator });
      this.defineElement("datalist", { codeGenerator });
      this.defineElement("dd", { codeGenerator });
      this.defineElement("del", { codeGenerator });
      this.defineElement("details", { codeGenerator });
      this.defineElement("dfn", { codeGenerator });
      this.defineElement("dialog", { codeGenerator });
      this.defineElement("div", { codeGenerator });
      this.defineElement("dl", { codeGenerator });
      this.defineElement("dt", { codeGenerator });
      this.defineElement("em", { codeGenerator });
      this.defineElement("fieldset", { codeGenerator });
      this.defineElement("figcaption", { codeGenerator });
      this.defineElement("figure", { codeGenerator });
      this.defineElement("footer", { codeGenerator });
      this.defineElement("form", { codeGenerator });
      this.defineElement("h1", { codeGenerator });
      this.defineElement("h2", { codeGenerator });
      this.defineElement("h3", { codeGenerator });
      this.defineElement("h4", { codeGenerator });
      this.defineElement("h5", { codeGenerator });
      this.defineElement("h6", { codeGenerator });
      this.defineElement("head", { codeGenerator });
      this.defineElement("header", { codeGenerator });
      this.defineElement("hgroup", { codeGenerator });
      this.defineElement("html", { codeGenerator });
      this.defineElement("i", { codeGenerator });
      this.defineElement("iframe", { codeGenerator });
      this.defineElement("ins", { codeGenerator });
      this.defineElement("kbd", { codeGenerator });
      this.defineElement("label", { codeGenerator });
      this.defineElement("legend", { codeGenerator });
      this.defineElement("li", { codeGenerator });
      this.defineElement("main", { codeGenerator });
      this.defineElement("map", { codeGenerator });
      this.defineElement("mark", { codeGenerator });
      this.defineElement("menu", { codeGenerator });
      this.defineElement("meter", { codeGenerator });
      this.defineElement("nav", { codeGenerator });
      this.defineElement("noscript", { codeGenerator });
      this.defineElement("object", { codeGenerator });
      this.defineElement("ol", { codeGenerator });
      this.defineElement("optgroup", { codeGenerator });
      this.defineElement("option", { codeGenerator });
      this.defineElement("output", { codeGenerator });
      this.defineElement("p", { codeGenerator });
      this.defineElement("picture", { codeGenerator });
      this.defineElement("portal", { codeGenerator });
      this.defineElement("pre", { codeGenerator });
      this.defineElement("progress", { codeGenerator });
      this.defineElement("q", { codeGenerator });
      this.defineElement("rp", { codeGenerator });
      this.defineElement("rt", { codeGenerator });
      this.defineElement("ruby", { codeGenerator });
      this.defineElement("s", { codeGenerator });
      this.defineElement("samp", { codeGenerator });
      this.defineElement("script", { codeGenerator });
      this.defineElement("search", { codeGenerator });
      this.defineElement("section", { codeGenerator });
      this.defineElement("select", { codeGenerator });
      this.defineElement("slot", { codeGenerator });
      this.defineElement("small", { codeGenerator });
      this.defineElement("span", { codeGenerator });
      this.defineElement("strong", { codeGenerator });
      this.defineElement("style", { codeGenerator });
      this.defineElement("sub", { codeGenerator });
      this.defineElement("summary", { codeGenerator });
      this.defineElement("sup", { codeGenerator });
      this.defineElement("table", { codeGenerator });
      this.defineElement("tbody", { codeGenerator });
      this.defineElement("td", { codeGenerator });
      this.defineElement("template", { codeGenerator });
      this.defineElement("textarea", { codeGenerator });
      this.defineElement("tfoot", { codeGenerator });
      this.defineElement("th", { codeGenerator });
      this.defineElement("thead", { codeGenerator });
      this.defineElement("time", { codeGenerator });
      this.defineElement("title", { codeGenerator });
      this.defineElement("tr", { codeGenerator });
      this.defineElement("u", { codeGenerator });
      this.defineElement("ul", { codeGenerator });
      this.defineElement("var", { codeGenerator });
      this.defineElement("video", { codeGenerator });
    });
  }

  /** @internal */
  viewContext: TagHelperHost;

  constructor(viewContext: TagHelperHost) {
    this.viewContext = viewContext;
  }

  attributes(attributes: HtmlAttributes | Hash<unknown, unknown> | null | undefined): SafeBuffer {
    if (!attributes) return htmlSafe("");
    const result = (
      this.tagOptions(toH<Hash<unknown, unknown> | Record<string, unknown>>(attributes)) ?? ""
    ).trim();
    return htmlSafe(result);
  }

  contentTagString(
    name: string,
    content: unknown,
    options: HtmlAttributes | Hash<unknown, unknown> | null | undefined,
    escape: boolean = true,
  ): SafeBuffer {
    let tagOptions: string | null | undefined;
    if (options != null) tagOptions = this.tagOptions(options, escape);

    if (escape && isPresent(content)) {
      content = unwrappedHtmlEscape(content);
    }
    return htmlSafe(
      `<${name}${tagOptions ?? ""}>${PRE_CONTENT_STRINGS[name] ?? ""}${rbObjAsString(content)}</${name}>`,
    );
  }

  tagOptions(
    options: HtmlAttributes | Hash<unknown, unknown> | null | undefined,
    escape: boolean = true,
  ): string | null {
    if (isBlank(options)) return null;
    let output = "";
    const sep = " ";
    eachPair(
      options as Hash<string, unknown> | Record<string, unknown>,
      (key: string, value: unknown) => {
        if (isBlank(key)) return;

        const name = rbObjAsString(key);
        if (isBlank(name)) return;

        const type = TAG_TYPES[name];
        if (type === "data" && (isPlainObject(value) || value instanceof Hash)) {
          eachPair(value, (k: string, v: unknown) => {
            if (isBlank(k) || isNil(v)) return;

            const nestedName = rbObjAsString(k);
            if (isBlank(nestedName)) return;

            output += sep;
            output += this.prefixTagOption(name, nestedName, v, escape);
          });
        } else if (type === "aria" && (isPlainObject(value) || value instanceof Hash)) {
          eachPair(value, (k: string, v: unknown) => {
            if (isBlank(k) || isNil(v)) return;

            const nestedName = rbObjAsString(k);
            if (isBlank(nestedName)) return;

            if (Array.isArray(v) || isPlainObject(v) || v instanceof Hash) {
              const tokens = buildTagValues(v);
              if (tokens.length === 0) return;

              v = (this.viewContext as TagHelperHost & { safeJoin: typeof safeJoin }).safeJoin(
                tokens,
                " ",
              );
            } else {
              v = rbObjAsString(v);
            }

            output += sep;
            output += this.prefixTagOption(name, nestedName, v, escape);
          });
        } else if (type === "boolean") {
          if (value != null && value !== false) {
            output += sep;
            output += this.booleanTagOption(name);
          }
        } else if (!isNil(value)) {
          output += sep;
          output += this.tagOption(name, value, escape);
        }
      },
    );
    return output === "" ? null : output;
  }

  /**
   * @inventedArm then — CONVERGEABLE helper-async-block-promise-arms
   * @internal
   */
  private tagString(
    name: string,
    content: unknown,
    options?: Record<string, unknown> | null,
    opts?: { escape?: boolean; block?: TagBlock },
  ): SafeBuffer | Promise<SafeBuffer> {
    const escape = opts?.escape !== false;
    if (opts?.block)
      return capture
        .call(this.viewContext, opts.block as (...args: unknown[]) => unknown, this)
        .then((content) => this.contentTagString(name, content, options, escape));
    return this.contentTagString(name, content, options, escape);
  }

  /** @internal */
  private selfClosingTagString(
    name: string,
    options: Record<string, unknown>,
    escape: boolean = true,
    tagSuffix: string = " />",
  ): SafeBuffer {
    return htmlSafe(`<${name}${this.tagOptions(options, escape) ?? ""}${tagSuffix}`);
  }

  /** @internal */
  private booleanTagOption(key: string): string {
    return `${key}="${key}"`;
  }

  /** @internal */
  private tagOption(key: string, value: unknown, escape: boolean): string {
    if (escape) key = xmlNameEscape(key);

    if (Array.isArray(value) || isPlainObject(value) || value instanceof Hash) {
      if (key === "class") value = buildTagValues(value);
      value = escape
        ? (this.viewContext as TagHelperHost & { safeJoin: typeof safeJoin }).safeJoin(
            value as unknown[],
            " ",
          )
        : aryJoin(value as unknown[], " ");
    } else if (value instanceof RegExp) {
      value = escape ? unwrappedHtmlEscape(value.source) : value.source;
    } else {
      value = escape ? unwrappedHtmlEscape(value) : rbObjAsString(value);
    }
    value = rbObjAsString(value);
    if ((value as string).includes('"')) value = (value as string).replaceAll('"', "&quot;");

    return `${key}="${value as string}"`;
  }

  /** @internal */
  private prefixTagOption(prefix: string, key: string, value: unknown, escape: boolean): string {
    key = rbObjAsString(key);
    if (_HUMPED_KEY.test(key)) key = key.replace(/[A-Z]/g, (hump) => `_${hump.toLowerCase()}`);
    key = `${prefix}-${dasherize(key)}`;
    if (!(
      typeof value === "string" ||
      typeof value === "symbol" ||
      value instanceof SafeBuffer ||
      value instanceof BigDecimal
    )) {
      value = ActiveSupportJSON.encode(value);
    }
    return this.tagOption(key, value, escape);
  }

  private respondToMissing(..._args: unknown[]): boolean {
    return true;
  }

  private methodMissing(called: string, ...args: unknown[]): SafeBuffer | Promise<SafeBuffer> {
    const last = args.length > 0 ? args[args.length - 1] : null;
    if (last === undefined) args.pop();
    const block = (typeof last === "function" ? args.pop() : undefined) as TagBlock | undefined;
    const { escape = true, ...options } = extractOptionsBang(args);
    const name = SVG_CAMELCASE_ELEMENTS.has(called)
      ? called
      : dasherize(called.replace(/(?<=[a-z0-9][A-Z]*)[A-Z]/g, (hump) => `_${hump.toLowerCase()}`));

    ensureValidHtml5TagName(name);

    const [content = null] = args;
    return this.tagString(name, content, options, {
      escape: escape as boolean,
      block,
    });
  }

  [key: string]: unknown;
}

Object.setPrototypeOf(
  TagBuilder.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(TagBuilder.prototype) as object) as object, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol" || prop in target || receiver === TagBuilder.prototype) {
        return Reflect.get(target, prop, receiver);
      }
      if (prop === "then" || prop === "catch" || prop === "finally") return undefined;

      const { methodMissing } = receiver as {
        methodMissing(called: string, ...args: unknown[]): SafeBuffer;
      };
      return (...args: unknown[]) => methodMissing.call(receiver, prop, ...args);
    },
  }),
);

/** @internal */
export function tagBuilder(this: TagHelperHost): ElementTagBuilder {
  return (this._tagBuilder ??= new TagBuilder(this)) as ElementTagBuilder;
}

export const TagHelper = {
  tag,
  contentTag,
  tokenList,
  classNames,
  cdataSection,
  escapeOnce,
  buildTagValues,
  tagBuilder,
};

include(TagHelper, CaptureHelper);
include(TagHelper, OutputSafetyHelper);
