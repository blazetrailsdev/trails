import * as Nokogiri from "@blazetrails/nokogiri";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { extend } from "@blazetrails/ruby-compat/include";
import { HTML, HTML4, HTML5, type VendorMethods as VendorMethodsShape } from "./namespaces.js";
import { Loofah } from "./loofah.js";
import type { DocumentFragment as Html4DocumentFragment } from "./loofah/html4/document-fragment.js";
import type { DocumentFragment as Html5DocumentFragment } from "./loofah/html5/document-fragment.js";
import { Scrub } from "./loofah/html5/scrub.js";
import type { Scrubber } from "./loofah/scrubber.js";
import { PermitScrubber, TargetScrubber, TextOnlyScrubber } from "./scrubbers.js";
import { DEFAULT_ALLOWED_ATTRIBUTES, DEFAULT_ALLOWED_TAGS } from "./config.js";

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
  tags?: Iterable<string>;
  attributes?: Iterable<string>;
  scrubber?: Scrubber;
}

HTML.Sanitizer = Sanitizer;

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
  sanitize(html: string): string;
  sanitize(html: null | undefined): null;
  sanitize(html: string | null | undefined): string | null;
  sanitize(html: string | null | undefined): string | null {
    if (html == null) return null;
    if (html.length === 0) return html;

    return this.serialize(this.scrub(this.parseFragment(html)));
  }

  /** @internal */
  protected parseFragment(html: string): Html4DocumentFragment {
    return Loofah.html4Fragment(html);
  }

  scrub(fragment: Html4DocumentFragment, _options: SanitizeOptions = {}): Html4DocumentFragment {
    return fragment.scrubBang(new TextOnlyScrubber());
  }

  /** @internal */
  protected serialize(fragment: Html4DocumentFragment): string {
    return this.properlyEncode(fragment, { encoding: "UTF-8" });
  }
}

export class HTML4LinkSanitizer extends Sanitizer {
  /** @internal */
  private readonly linkScrubber: TargetScrubber;

  constructor() {
    super();
    this.linkScrubber = new TargetScrubber();
    this.linkScrubber.tags = ["a"];
    this.linkScrubber.attributes = ["href"];
  }

  sanitize(html: string): string;
  sanitize(html: null | undefined): null;
  sanitize(html: string | null | undefined): string | null;
  sanitize(html: string | null | undefined): string | null {
    if (html == null) return null;
    if (html.length === 0) return html;

    return this.serialize(this.scrub(this.parseFragment(html)));
  }

  /** @internal */
  protected parseFragment(html: string): Html4DocumentFragment {
    return Loofah.html4Fragment(html);
  }

  scrub(fragment: Html4DocumentFragment, _options: SanitizeOptions = {}): Html4DocumentFragment {
    return fragment.scrubBang(this.linkScrubber);
  }

  /** @internal */
  protected serialize(fragment: Html4DocumentFragment): string {
    return this.properlyEncode(fragment, { encoding: "UTF-8" });
  }
}

export class HTML4SafeListSanitizer extends Sanitizer {
  static allowedTags: Set<string> = new Set(DEFAULT_ALLOWED_TAGS);

  static allowedAttributes: Set<string> = new Set(DEFAULT_ALLOWED_ATTRIBUTES);

  /** @internal */
  private readonly prune: boolean;

  constructor({ prune = false }: { prune?: boolean } = {}) {
    super();
    this.prune = prune;
  }

  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
  sanitize(html: string | null | undefined, options: SanitizeOptions = {}): string | null {
    if (html == null) return null;
    if (html.length === 0) return html;

    return this.serialize(this.scrub(this.parseFragment(html), options));
  }

  /** @internal */
  protected parseFragment(html: string): Html4DocumentFragment {
    return Loofah.html4Fragment(html);
  }

  scrub(fragment: Html4DocumentFragment, options: SanitizeOptions = {}): Html4DocumentFragment {
    const scrubber = options.scrubber;
    if (scrubber) {
      return fragment.scrubBang(scrubber);
    } else if (this.allowedTags(options) || this.allowedAttributes(options)) {
      const permitScrubber = new PermitScrubber({ prune: this.prune });
      permitScrubber.tags = this.allowedTags(options);
      permitScrubber.attributes = this.allowedAttributes(options);
      return fragment.scrubBang(permitScrubber);
    } else {
      return fragment.scrubBang("strip");
    }
  }

  sanitizeCss(styleString: string): string {
    return Scrub.scrubCss(styleString);
  }

  /** @internal */
  protected serialize(fragment: Html4DocumentFragment): string {
    return this.properlyEncode(fragment, { encoding: "UTF-8" });
  }

  /** @internal */
  private allowedTags(options: SanitizeOptions): Iterable<string> {
    return options.tags != null && (options.tags as unknown) !== false
      ? options.tags
      : (this.constructor as typeof HTML4SafeListSanitizer).allowedTags;
  }

  /** @internal */
  private allowedAttributes(options: SanitizeOptions): Iterable<string> {
    return options.attributes != null && (options.attributes as unknown) !== false
      ? options.attributes
      : (this.constructor as typeof HTML4SafeListSanitizer).allowedAttributes;
  }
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
  sanitize(html: string): string;
  sanitize(html: null | undefined): null;
  sanitize(html: string | null | undefined): string | null;
  sanitize(html: string | null | undefined): string | null {
    if (html == null) return null;
    if (html.length === 0) return html;

    return this.serialize(this.scrub(this.parseFragment(html)));
  }

  /** @internal */
  protected parseFragment(html: string): Html5DocumentFragment {
    return Loofah.html5Fragment(html);
  }

  scrub(fragment: Html5DocumentFragment, _options: SanitizeOptions = {}): Html5DocumentFragment {
    return fragment.scrubBang(new TextOnlyScrubber());
  }

  /** @internal */
  protected serialize(fragment: Html5DocumentFragment): string {
    return this.properlyEncode(fragment, { encoding: "UTF-8" });
  }
}

export class HTML5LinkSanitizer extends Sanitizer {
  /** @internal */
  private readonly linkScrubber: TargetScrubber;

  constructor() {
    super();
    this.linkScrubber = new TargetScrubber();
    this.linkScrubber.tags = ["a"];
    this.linkScrubber.attributes = ["href"];
  }

  sanitize(html: string): string;
  sanitize(html: null | undefined): null;
  sanitize(html: string | null | undefined): string | null;
  sanitize(html: string | null | undefined): string | null {
    if (html == null) return null;
    if (html.length === 0) return html;

    return this.serialize(this.scrub(this.parseFragment(html)));
  }

  /** @internal */
  protected parseFragment(html: string): Html5DocumentFragment {
    return Loofah.html5Fragment(html);
  }

  scrub(fragment: Html5DocumentFragment, _options: SanitizeOptions = {}): Html5DocumentFragment {
    return fragment.scrubBang(this.linkScrubber);
  }

  /** @internal */
  protected serialize(fragment: Html5DocumentFragment): string {
    return this.properlyEncode(fragment, { encoding: "UTF-8" });
  }
}

export class HTML5SafeListSanitizer extends Sanitizer {
  static allowedTags: Set<string> = new Set(DEFAULT_ALLOWED_TAGS);

  static allowedAttributes: Set<string> = new Set(DEFAULT_ALLOWED_ATTRIBUTES);

  /** @internal */
  private readonly prune: boolean;

  constructor({ prune = false }: { prune?: boolean } = {}) {
    super();
    this.prune = prune;
  }

  sanitize(html: string, options?: SanitizeOptions): string;
  sanitize(html: null | undefined, options?: SanitizeOptions): null;
  sanitize(html: string | null | undefined, options?: SanitizeOptions): string | null;
  sanitize(html: string | null | undefined, options: SanitizeOptions = {}): string | null {
    if (html == null) return null;
    if (html.length === 0) return html;

    return this.serialize(this.scrub(this.parseFragment(html), options));
  }

  /** @internal */
  protected parseFragment(html: string): Html5DocumentFragment {
    return Loofah.html5Fragment(html);
  }

  scrub(fragment: Html5DocumentFragment, options: SanitizeOptions = {}): Html5DocumentFragment {
    const scrubber = options.scrubber;
    if (scrubber) {
      return fragment.scrubBang(scrubber);
    } else if (this.allowedTags(options) || this.allowedAttributes(options)) {
      const permitScrubber = new PermitScrubber({ prune: this.prune });
      permitScrubber.tags = this.allowedTags(options);
      permitScrubber.attributes = this.allowedAttributes(options);
      return fragment.scrubBang(permitScrubber);
    } else {
      return fragment.scrubBang("strip");
    }
  }

  sanitizeCss(styleString: string): string {
    return Scrub.scrubCss(styleString);
  }

  /** @internal */
  protected serialize(fragment: Html5DocumentFragment): string {
    return this.properlyEncode(fragment, { encoding: "UTF-8" });
  }

  /** @internal */
  private allowedTags(options: SanitizeOptions): Iterable<string> {
    return options.tags != null && (options.tags as unknown) !== false
      ? options.tags
      : (this.constructor as typeof HTML5SafeListSanitizer).allowedTags;
  }

  /** @internal */
  private allowedAttributes(options: SanitizeOptions): Iterable<string> {
    return options.attributes != null && (options.attributes as unknown) !== false
      ? options.attributes
      : (this.constructor as typeof HTML5SafeListSanitizer).allowedAttributes;
  }
}
