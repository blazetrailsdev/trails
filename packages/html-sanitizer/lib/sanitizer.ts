/* eslint-disable @typescript-eslint/no-namespace -- `HTML::Concern::Parser` and `Scrubber` nest modules that share `parse_fragment` / `scrub` (`rails/html/sanitizer.rb:47-187`); nested namespaces keep every one at its Rails name. */
import * as Nokogiri from "@blazetrails/nokogiri";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { extend, include, included, rbObjDup } from "@blazetrails/ruby-compat/include";
import { HTML, HTML4, HTML5, type VendorMethods as VendorMethodsShape } from "./namespaces.js";
import { Loofah } from "./loofah.js";
import type { DocumentFragment as Html4DocumentFragment } from "./loofah/html4/document-fragment.js";
import type { DocumentFragment as Html5DocumentFragment } from "./loofah/html5/document-fragment.js";
import { Scrub } from "./loofah/html5/scrub.js";
import type { Scrubber } from "./loofah/scrubber.js";
import { PermitScrubber, TargetScrubber, TextOnlyScrubber } from "./scrubbers.js";

export class Sanitizer {
  declare static readonly fullSanitizer: VendorMethodsShape["fullSanitizer"];
  declare static readonly linkSanitizer: VendorMethodsShape["linkSanitizer"];
  declare static readonly safeListSanitizer: VendorMethodsShape["safeListSanitizer"];
  declare static readonly whiteListSanitizer: VendorMethodsShape["whiteListSanitizer"];
  declare private static _html5Support: boolean | undefined;

  static isHtml5Support(): boolean {
    if (Object.hasOwn(this, "_html5Support")) return this._html5Support!;

    return (this._html5Support = "HTML5" in Nokogiri);
  }

  static bestSupportedVendor(): VendorMethodsShape {
    return this.isHtml5Support() ? HTML5.Sanitizer : HTML4.Sanitizer;
  }

  static isAllowedUri(uriString: string): boolean {
    return Scrub.isAllowedUri(uriString);
  }

  sanitize(
    _html: string | null | undefined,
    _options: SanitizeOptions = {},
  ): string | null | undefined {
    throw new NotImplementedError("subclasses must implement sanitize method.");
  }

  /** @internal */
  protected removeXpaths<T extends Nokogiri.Node | Html4DocumentFragment | Html5DocumentFragment>(
    node: T,
    xpaths: unknown,
  ): T {
    node.xpath(...(Array.isArray(xpaths) ? xpaths : [xpaths])).remove();
    return node;
  }

  /** @internal */
  protected properlyEncode(
    fragment: Html4DocumentFragment | Html5DocumentFragment,
    options: { encoding?: string | null },
  ): string {
    return fragment.isXml() ? fragment.toXml(options) : fragment.toHtml(options);
  }
}

export interface SanitizeOptions {
  tags?: Iterable<string> | null;
  attributes?: Iterable<string> | null;
  scrubber?: Scrubber;
}

HTML.Sanitizer = Sanitizer;

type DocumentFragment = Html4DocumentFragment | Html5DocumentFragment;

interface ComposedSanitizeHost {
  parseFragment(html: string): DocumentFragment;
  scrub(fragment: DocumentFragment, options?: SanitizeOptions): DocumentFragment;
  serialize(fragment: DocumentFragment): string;
}

interface LinkHost {
  readonly _linkScrubber: TargetScrubber;
}

interface SafeListClass {
  allowedTags: Iterable<string> | null;
  allowedAttributes: Iterable<string> | null;
  _allowedTags?: Iterable<string> | null;
  _allowedAttributes?: Iterable<string> | null;
}

interface SafeListHost {
  readonly _prune: boolean;
  allowedTags(options: SanitizeOptions): Iterable<string> | null;
  allowedAttributes(options: SanitizeOptions): Iterable<string> | null;
}

interface SerializeHost {
  properlyEncode(fragment: DocumentFragment, options: { encoding?: string | null }): string;
}

export namespace Concern {
  export namespace ComposedSanitize {
    export function sanitize(html: string, options?: SanitizeOptions): string;
    export function sanitize(html: null | undefined, options?: SanitizeOptions): null;
    export function sanitize(
      html: string | null | undefined,
      options?: SanitizeOptions,
    ): string | null;
    export function sanitize(
      this: ComposedSanitizeHost,
      html: string | null | undefined,
      options: SanitizeOptions = {},
    ): string | null {
      if (html == null) return null;
      if (html.length === 0) return html;

      return this.serialize(this.scrub(this.parseFragment(html), options));
    }
  }

  export namespace Parser {
    export interface HTML4 {
      parseFragment(html: string): Html4DocumentFragment;
    }

    export namespace HTML4 {
      export function parseFragment(html: string): Html4DocumentFragment {
        return Loofah.html4Fragment(html);
      }
    }

    export interface HTML5 {
      parseFragment(html: string): Html5DocumentFragment;
    }

    export namespace HTML5 {
      export function parseFragment(html: string): Html5DocumentFragment {
        return Loofah.html5Fragment(html);
      }
    }
  }

  export namespace Scrubber {
    export interface Full {
      scrub(fragment: DocumentFragment, options?: SanitizeOptions): DocumentFragment;
    }

    export namespace Full {
      export function scrub(
        fragment: DocumentFragment,
        _options: SanitizeOptions = {},
      ): DocumentFragment {
        return fragment.scrubBang(new TextOnlyScrubber());
      }
    }

    export interface Link {
      scrub(fragment: DocumentFragment, options?: SanitizeOptions): DocumentFragment;
    }

    export namespace Link {
      export function scrub(
        this: LinkHost,
        fragment: DocumentFragment,
        _options: SanitizeOptions = {},
      ): DocumentFragment {
        return fragment.scrubBang(this._linkScrubber);
      }
    }

    export interface SafeList {
      scrub(fragment: DocumentFragment, options?: SanitizeOptions): DocumentFragment;
      sanitizeCss(styleString: string): string;
      /** @internal */
      allowedTags(options: SanitizeOptions): Iterable<string> | null;
      /** @internal */
      allowedAttributes(options: SanitizeOptions): Iterable<string> | null;
    }

    export namespace SafeList {
      export const DEFAULT_ALLOWED_TAGS: ReadonlySet<string> = new Set([
        "a",
        "abbr",
        "acronym",
        "address",
        "b",
        "big",
        "blockquote",
        "br",
        "cite",
        "code",
        "dd",
        "del",
        "dfn",
        "div",
        "dl",
        "dt",
        "em",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "hr",
        "i",
        "img",
        "ins",
        "kbd",
        "li",
        "mark",
        "ol",
        "p",
        "pre",
        "samp",
        "small",
        "span",
        "strong",
        "sub",
        "sup",
        "time",
        "tt",
        "ul",
        "var",
      ]);

      export const DEFAULT_ALLOWED_ATTRIBUTES: ReadonlySet<string> = new Set([
        "abbr",
        "alt",
        "cite",
        "class",
        "datetime",
        "height",
        "href",
        "lang",
        "name",
        "src",
        "title",
        "width",
        "xml:lang",
      ]);

      export function scrub(
        this: SafeListHost,
        fragment: DocumentFragment,
        options: SanitizeOptions = {},
      ): DocumentFragment {
        const scrubber = options.scrubber;
        if (scrubber) {
          return fragment.scrubBang(scrubber);
        } else if (this.allowedTags(options) || this.allowedAttributes(options)) {
          const permitScrubber = new PermitScrubber({ prune: this._prune });
          permitScrubber.tags = this.allowedTags(options);
          permitScrubber.attributes = this.allowedAttributes(options);
          return fragment.scrubBang(permitScrubber);
        } else {
          return fragment.scrubBang("strip");
        }
      }

      export function sanitizeCss(styleString: string): string {
        return Scrub.scrubCss(styleString);
      }

      /** @internal */
      export function allowedTags(
        this: { constructor: unknown },
        options: SanitizeOptions,
      ): Iterable<string> | null {
        return options.tags != null && (options.tags as unknown) !== false
          ? options.tags
          : (this.constructor as SafeListClass).allowedTags;
      }

      /** @internal */
      export function allowedAttributes(
        this: { constructor: unknown },
        options: SanitizeOptions,
      ): Iterable<string> | null {
        return options.attributes != null && (options.attributes as unknown) !== false
          ? options.attributes
          : (this.constructor as SafeListClass).allowedAttributes;
      }
    }
  }

  export namespace Serializer {
    export interface UTF8Encode {
      serialize(fragment: DocumentFragment): string;
    }

    export namespace UTF8Encode {
      export function serialize(this: SerializeHost, fragment: DocumentFragment): string {
        return this.properlyEncode(fragment, { encoding: "UTF-8" });
      }
    }
  }
}

Object.defineProperty(Concern.Scrubber.SafeList, included, {
  value(klass: SafeListClass): void {
    Object.defineProperties(klass, {
      allowedTags: {
        get(this: SafeListClass) {
          return Object.hasOwn(this, "_allowedTags") ? this._allowedTags : null;
        },
        set(this: SafeListClass, allowedTags: Iterable<string> | null) {
          this._allowedTags = allowedTags;
        },
        configurable: true,
      },
      allowedAttributes: {
        get(this: SafeListClass) {
          return Object.hasOwn(this, "_allowedAttributes") ? this._allowedAttributes : null;
        },
        set(this: SafeListClass, allowedAttributes: Iterable<string> | null) {
          this._allowedAttributes = allowedAttributes;
        },
        configurable: true,
      },
    });

    klass.allowedTags = rbObjDup(Concern.Scrubber.SafeList.DEFAULT_ALLOWED_TAGS);
    klass.allowedAttributes = rbObjDup(Concern.Scrubber.SafeList.DEFAULT_ALLOWED_ATTRIBUTES);
  },
});

HTML.Concern = Concern;

export const VendorMethods: VendorMethodsShape = {
  get fullSanitizer() {
    return HTML4.FullSanitizer;
  },

  get linkSanitizer() {
    return HTML4.LinkSanitizer;
  },

  get safeListSanitizer() {
    return HTML4.SafeListSanitizer;
  },

  get whiteListSanitizer() {
    return this.safeListSanitizer;
  },
};

HTML4.Sanitizer = { VendorMethods } as typeof HTML4.Sanitizer;
extend(HTML4.Sanitizer, VendorMethods);
extend(Sanitizer, VendorMethods);

export class HTML4FullSanitizer extends Sanitizer {
  static {
    include(this, Concern.ComposedSanitize);
    include(this, Concern.Parser.HTML4);
    include(this, Concern.Scrubber.Full);
    include(this, Concern.Serializer.UTF8Encode);
  }
}

export interface HTML4FullSanitizer
  extends Concern.Parser.HTML4, Concern.Scrubber.Full, Concern.Serializer.UTF8Encode {
  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
}

export class HTML4LinkSanitizer extends Sanitizer {
  static {
    include(this, Concern.ComposedSanitize);
    include(this, Concern.Parser.HTML4);
    include(this, Concern.Scrubber.Link);
    include(this, Concern.Serializer.UTF8Encode);
  }

  /** @internal */
  readonly _linkScrubber: TargetScrubber;

  constructor() {
    super();
    this._linkScrubber = new TargetScrubber();
    this._linkScrubber.tags = ["a"];
    this._linkScrubber.attributes = ["href"];
  }
}

export interface HTML4LinkSanitizer
  extends Concern.Parser.HTML4, Concern.Scrubber.Link, Concern.Serializer.UTF8Encode {
  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
}

export class HTML4SafeListSanitizer extends Sanitizer {
  static {
    include(this, Concern.ComposedSanitize);
    include(this, Concern.Parser.HTML4);
    include(this, Concern.Scrubber.SafeList);
    include(this, Concern.Serializer.UTF8Encode);
  }

  declare static allowedTags: Iterable<string> | null;
  declare static allowedAttributes: Iterable<string> | null;

  /** @internal */
  readonly _prune: boolean;

  constructor({ prune = false }: { prune?: boolean } = {}) {
    super();
    this._prune = prune;
  }
}

export interface HTML4SafeListSanitizer
  extends Concern.Parser.HTML4, Concern.Scrubber.SafeList, Concern.Serializer.UTF8Encode {
  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
}

export class HTML5Sanitizer {
  static get fullSanitizer(): typeof HTML5FullSanitizer {
    return HTML5.FullSanitizer;
  }

  static get linkSanitizer(): typeof HTML5LinkSanitizer {
    return HTML5.LinkSanitizer;
  }

  static get safeListSanitizer(): typeof HTML5SafeListSanitizer {
    return HTML5.SafeListSanitizer;
  }

  static get whiteListSanitizer(): typeof HTML5SafeListSanitizer {
    return this.safeListSanitizer;
  }
}

if (Sanitizer.isHtml5Support()) HTML5.Sanitizer = HTML5Sanitizer;

export class HTML5FullSanitizer extends Sanitizer {
  static {
    include(this, Concern.ComposedSanitize);
    include(this, Concern.Parser.HTML5);
    include(this, Concern.Scrubber.Full);
    include(this, Concern.Serializer.UTF8Encode);
  }
}

export interface HTML5FullSanitizer
  extends Concern.Parser.HTML5, Concern.Scrubber.Full, Concern.Serializer.UTF8Encode {
  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
}

export class HTML5LinkSanitizer extends Sanitizer {
  static {
    include(this, Concern.ComposedSanitize);
    include(this, Concern.Parser.HTML5);
    include(this, Concern.Scrubber.Link);
    include(this, Concern.Serializer.UTF8Encode);
  }

  /** @internal */
  readonly _linkScrubber: TargetScrubber;

  constructor() {
    super();
    this._linkScrubber = new TargetScrubber();
    this._linkScrubber.tags = ["a"];
    this._linkScrubber.attributes = ["href"];
  }
}

export interface HTML5LinkSanitizer
  extends Concern.Parser.HTML5, Concern.Scrubber.Link, Concern.Serializer.UTF8Encode {
  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
}

export class HTML5SafeListSanitizer extends Sanitizer {
  static {
    include(this, Concern.ComposedSanitize);
    include(this, Concern.Parser.HTML5);
    include(this, Concern.Scrubber.SafeList);
    include(this, Concern.Serializer.UTF8Encode);
  }

  declare static allowedTags: Iterable<string> | null;
  declare static allowedAttributes: Iterable<string> | null;

  /** @internal */
  readonly _prune: boolean;

  constructor({ prune = false }: { prune?: boolean } = {}) {
    super();
    this._prune = prune;
  }
}

export interface HTML5SafeListSanitizer
  extends Concern.Parser.HTML5, Concern.Scrubber.SafeList, Concern.Serializer.UTF8Encode {
  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
}
