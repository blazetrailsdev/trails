import { HTML5, XML, type Node } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { TopLevel } from "@blazetrails/ruby-compat/classpath";
import { isInclude } from "@blazetrails/ruby-compat/enumerable";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbRegMatchP } from "@blazetrails/ruby-compat/regexp";
import { Set } from "@blazetrails/ruby-compat/set";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { isValidEncoding, rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { Thread } from "@blazetrails/ruby-compat/thread";

import { Config } from "./config.js";
import "./config/default.js";
import "./config/restricted.js";
import "./config/basic.js";
import "./config/relaxed.js";
import { CSS } from "./css.js";
import { CleanCDATA } from "./transformers/clean-cdata.js";
import {
  CleanComment,
  TEXT_CONTENT_ELEMENTS,
  UNSAFE_COMMENT_CONTENT,
} from "./transformers/clean-comment.js";
import * as TransformersCSS from "./transformers/clean-css.js";
import { CleanDoctype } from "./transformers/clean-doctype.js";
import { CleanElement } from "./transformers/clean-element.js";
import { CleanProcessingInstruction } from "./transformers/clean-processing-instruction.js";
import { VERSION } from "./version.js";

type Removal = InstanceType<typeof CleanElement.Removal>;
type ConfigHash = Record<string, unknown> & {
  attributes: Record<string, Iterable<string>>;
  elements: Iterable<string>;
  parserOptions: Record<string, unknown>;
};
type Transform = (node: Node) => Removal | null;

export class Sanitize {
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: typeof VERSION = VERSION;
  static readonly Config: typeof Config = Config;
  static get CSS(): typeof CSS {
    return CSS;
  }
  /** @noRailsEquivalent PERMANENT */
  static readonly Transformers = {
    /** @noRailsEquivalent CONVERGEABLE extra-surface-credits-a-reopened-modules-constants */
    CleanCDATA,
    /** @noRailsEquivalent CONVERGEABLE extra-surface-credits-a-reopened-modules-constants */
    TEXT_CONTENT_ELEMENTS,
    /** @noRailsEquivalent CONVERGEABLE extra-surface-credits-a-reopened-modules-constants */
    UNSAFE_COMMENT_CONTENT,
    CleanComment,
    CleanDoctype,
    get CleanElement(): typeof CleanElement {
      return CleanElement;
    },
    CleanProcessingInstruction,
    CSS: {
      get CleanAttribute(): typeof TransformersCSS.CleanAttribute {
        return TransformersCSS.CleanAttribute;
      },
      get CleanElement(): typeof TransformersCSS.CleanElement {
        return TransformersCSS.CleanElement;
      },
    },
  };

  static readonly REGEX_HTML_CONTROL_CHARACTERS =
    // eslint-disable-next-line no-control-regex
    /[\u0001-\u0008\u000b\u000e-\u001f\u007f-\u009f]+/u;

  static readonly REGEX_HTML_NON_CHARACTERS =
    /[\ufdd0-\ufdef\ufffe\uffff\u{1fffe}\u{1ffff}\u{2fffe}\u{2ffff}\u{3fffe}\u{3ffff}\u{4fffe}\u{4ffff}\u{5fffe}\u{5ffff}\u{6fffe}\u{6ffff}\u{7fffe}\u{7ffff}\u{8fffe}\u{8ffff}\u{9fffe}\u{9ffff}\u{afffe}\u{affff}\u{bfffe}\u{bffff}\u{cfffe}\u{cffff}\u{dfffe}\u{dffff}\u{efffe}\u{effff}\u{ffffe}\u{fffff}\u{10fffe}\u{10ffff}]+/u;

  static readonly REGEX_PROTOCOL = /^[ \t\r\n\f\v]*([^/#]*?)(?::|&#0*58|&#x0*3a)/i;

  static readonly REGEX_UNSUITABLE_CHARS = new RegExp(
    `(?:${Sanitize.REGEX_HTML_CONTROL_CHARACTERS.source}|${Sanitize.REGEX_HTML_NON_CHARACTERS.source})`,
    "gu",
  );

  declare static cleanDocument: typeof Sanitize.document;
  declare static clean: typeof Sanitize.fragment;
  declare static cleanNodeBang: typeof Sanitize.nodeBang;
  declare cleanDocument: Sanitize["document"];
  declare clean: Sanitize["fragment"];
  declare cleanNodeBang: Sanitize["nodeBang"];

  readonly config: ConfigHash;

  private readonly _transformers: unknown[];
  private readonly _transformerConfig: Record<string, unknown>;

  static document(html: unknown, config: object = {}): string {
    return new Sanitize(config).document(html);
  }

  static fragment(html: unknown, config: object = {}): string {
    return new Sanitize(config).fragment(html);
  }

  static nodeBang<T extends Node>(node: T, config: object = {}): T {
    return new Sanitize(config).nodeBang(node);
  }

  constructor(config: object = {}) {
    this.config = Config.merge(Config.DEFAULT, config) as ConfigHash;

    const transformers = this.config.transformers as { call?: unknown } | null;
    this._transformers =
      typeof transformers?.call === "function" ? [transformers] : [...rbFArray(transformers)];

    this._transformers.push(new CleanElement(this.config));
    this._transformers.push(CleanComment);

    let scss: CSS | undefined;
    if (isInclude(this.config.elements, "style")) {
      scss = new CSS(config);
      this._transformers.push(new TransformersCSS.CleanElement(scss));
    }

    if (Object.values(this.config.attributes).some((attr) => isInclude(attr, "style"))) {
      scss ??= new CSS(config);
      this._transformers.push(new TransformersCSS.CleanAttribute(scss));
    }

    this._transformers.push(CleanDoctype);
    this._transformers.push(CleanCDATA);
    this._transformers.push(CleanProcessingInstruction);

    this._transformerConfig = { config: this.config };
  }

  document(html: unknown): string {
    if (!rtest(html)) return "";

    const doc = HTML5.parse(this.preprocess(html), null, null, this.config.parserOptions);
    this.nodeBang(doc);
    return this.toHtml(doc);
  }

  fragment(html: unknown): string {
    if (!rtest(html)) return "";

    const frag = HTML5.fragment(this.preprocess(html), null, this.config.parserOptions);
    this.nodeBang(frag);
    return this.toHtml(frag);
  }

  nodeBang<T extends Node>(node: T): T {
    if (!((node as unknown) instanceof XML.Node)) throw new ArgumentError();

    if (node instanceof XML.Document) {
      if (!isInclude(this.config.elements, "html")) {
        throw new Sanitize.Error('When sanitizing a document, "<html>" must be allowlisted.');
      }
    }

    const nodeAllowlist = new Set<Node>();
    const parent = !(node instanceof XML.Document) ? node.parent : null;

    let previousSibling: Node | null = null;
    let nextSibling: Node | null = null;
    if (parent) {
      previousSibling = node.previousSibling;
      nextSibling = node.nextSibling;
    }

    const transform: Transform = (n) => this.transformNodeBang(n, nodeAllowlist);
    const removal = this.traverse(node, transform);

    if (removal) {
      this.traverseReplacement(
        removal.parent,
        removal.previousSibling,
        removal.nextSibling,
        transform,
      );
    } else if (parent && !rbEqual(node.parent, parent)) {
      this.traverseReplacement(parent, previousSibling, nextSibling, transform);
    }

    return node;
  }

  /** @internal */
  protected preprocess(html: unknown): string {
    html = rbObjAsString(html);

    if (rbObjEncoding(html as string | Uint8Array).name !== "UTF-8") {
      html = encode(html as Uint8Array, "UTF-8", { invalid: ":replace", undef: ":replace" });
    } else if (html instanceof Uint8Array) {
      if (!isValidEncoding(html, "UTF-8"))
        throw new ArgumentError("invalid byte sequence in UTF-8");
      html = new TextDecoder("utf-8", { ignoreBOM: true }).decode(html);
    }

    return (html as string).replace(Sanitize.REGEX_UNSUITABLE_CHARS, "");
  }

  /** @internal */
  protected removeUnsafeUnescapedTextBang(node: Node): void {
    if (!(node.isElement() && node.namespace === null)) return;

    const endTagRegex = hashAref(CleanElement.UNESCAPED_TEXT_END_TAGS, node.name!) as RegExp | null;
    if (!(endTagRegex && rbRegMatchP(endTagRegex, node.content))) return;

    node.children.unlink();
  }

  /** @internal */
  protected resumeAfterRemoval(
    parent: Node,
    prev: Node | null,
    removal: Removal,
    stop: Node | null,
    block: Transform,
  ): Node | null {
    const first = removal.previousSibling ? removal.previousSibling.nextSibling : parent.child;

    if (rbEqual(removal.previousSibling, prev)) return first;

    const resume = rbEqual(prev?.parent, parent) ? prev!.nextSibling : parent.child;

    if (!rbEqual(first, removal.nextSibling)) {
      let reached = false;
      let sibling = resume;

      while (sibling && !rbEqual(sibling, stop)) {
        if (rbEqual(sibling, first)) {
          reached = true;
          break;
        }
        sibling = sibling.nextSibling;
      }

      if (!reached) {
        this.traverseReplacement(parent, removal.previousSibling, removal.nextSibling, block);
      }
    }

    return resume;
  }

  /** @internal */
  protected toHtml(node: Node): string {
    return node.toHtml({ preserveNewline: true });
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  protected transformNodeBang(node: Node, nodeAllowlist: Set<Node>): Removal | null {
    let removal: Removal | null = null;

    this._transformers.forEach((transformer) => {
      const config = this._transformerConfig;
      config.isAllowlisted = config.isWhitelisted = nodeAllowlist.has(node);
      config.node = node;
      config.nodeName = node.name!.toLowerCase();
      config.nodeAllowlist = config.nodeWhitelist = nodeAllowlist;

      const result = rbProcCall(transformer, { ...config });
      if (typeof (result as PromiseLike<unknown> | null)?.then === "function") {
        throw new TypeError("a transformer must be synchronous, and this one answered a promise", {
          cause: new Thread(() => result),
        });
      }

      if (result instanceof CleanElement.Removal) {
        removal = result;
      } else if (isPlainHash(result)) {
        const resultAllowlist = rtest(result.nodeAllowlist)
          ? result.nodeAllowlist
          : result.nodeWhitelist;

        if (rbObjRespondTo(resultAllowlist, "each")) {
          nodeAllowlist.merge(resultAllowlist as Iterable<Node>);
        }
      }
    });

    return removal;
  }

  /** @internal */
  protected traverse(node: Node, block: Transform): Removal | null {
    const result = block(node);

    const child = node.child;

    if (child !== null) {
      this.traverseSiblings(node, child, null, block);
      this.removeUnsafeUnescapedTextBang(node);
    }

    return result;
  }

  /** @internal */
  protected traverseReplacement(
    parent: Node,
    previousSibling: Node | null,
    nextSibling: Node | null,
    block: Transform,
  ): void {
    const first = rbEqual(previousSibling?.parent, parent)
      ? previousSibling!.nextSibling
      : parent.child;
    const stop = rbEqual(nextSibling?.parent, parent) ? nextSibling : null;

    this.traverseSiblings(parent, first, stop, block);

    this.removeUnsafeUnescapedTextBang(parent);
  }

  /** @internal */
  protected traverseSiblings(
    parent: Node,
    node: Node | null,
    stop: Node | null,
    block: Transform,
  ): void {
    while (node && !rbEqual(node, stop)) {
      const prev = node.previousSibling;
      const removal = this.traverse(node, block);

      if (rbEqual(node.parent, parent)) {
        node = node.nextSibling;
      } else if (rbEqual(removal?.parent, parent)) {
        node = this.resumeAfterRemoval(parent, prev, removal!, stop, block);
      } else {
        if (removal) {
          this.traverseReplacement(
            removal.parent,
            removal.previousSibling,
            removal.nextSibling,
            block,
          );
        }
        node = rbEqual(prev?.parent, parent) ? prev!.nextSibling : parent.child;
      }
    }
  }

  static readonly Error = class Error extends StandardError {};
}
Sanitize.cleanDocument = Sanitize.document;
Sanitize.clean = Sanitize.fragment;
Sanitize.cleanNodeBang = Sanitize.nodeBang;
Sanitize.prototype.cleanDocument = Sanitize.prototype.document;
Sanitize.prototype.clean = Sanitize.prototype.fragment;
Sanitize.prototype.cleanNodeBang = Sanitize.prototype.nodeBang;
constSet(TopLevel, "Sanitize", Sanitize);
constSet(Sanitize, "Error", Sanitize.Error);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Sanitize, "Error", "Sanitize::Error"]]);
