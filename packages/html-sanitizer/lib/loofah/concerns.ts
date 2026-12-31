import { XML, type Document, type Html5Node, type NodeSet, type Node } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { extend, included, rbCallSuper, type Included } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

import { Scrubber, ScrubberNotFound } from "./scrubber.js";
import { Scrubbers } from "./scrubbers.js";

export const ScrubBehavior = {
  Node: {
    scrubBang<T extends Node>(this: T, scrubber: unknown): T {
      scrubber = ScrubBehavior.resolveScrubber(scrubber);
      if (this instanceof XML.Document) {
        const root = this.root;
        if (root) (scrubber as Scrubber).traverse(root as Html5Node);
      } else if (this instanceof XML.DocumentFragment) {
        (this.children as ScrubNodeSet).scrubBang(scrubber);
      } else {
        (scrubber as Scrubber).traverse(this as unknown as Html5Node);
      }
      return this;
    },
  },

  NodeSet: {
    scrubBang<T extends NodeSet>(this: T, scrubber: unknown): T {
      this.each((node) => (node as ScrubNode).scrubBang(scrubber));
      return this;
    },
  },

  resolveScrubber(scrubber: unknown): Scrubber {
    if (typeof scrubber === "string" && Object.hasOwn(Scrubbers.MAP, scrubber)) {
      scrubber = new Scrubbers.MAP[scrubber]();
    }
    if (!(scrubber instanceof Scrubber)) {
      throw new ScrubberNotFound(`not a Scrubber or a scrubber name: ${rbInspect(scrubber)}`);
    }

    return scrubber;
  },
};

type ScrubNode = Html5Node & Included<typeof ScrubBehavior.Node>;
type ScrubNodeSet = NodeSet & Included<typeof ScrubBehavior.NodeSet>;

interface TextBehaviorHost {
  serializeRoot(): Node | null;
  encodeSpecialChars(string: string): string;
  dup(): TextBehaviorHost & { scrubBang(scrubber: unknown): TextBehaviorHost };
  text(options?: TextBehaviorOptions): string;
}

export interface TextBehaviorOptions {
  encodeSpecialChars?: boolean;
}

function text(this: TextBehaviorHost, options: TextBehaviorOptions = {}): string {
  const result =
    this.serializeRoot() != null
      ? this.serializeRoot()!
          .children.toA()
          .filter((child) => !child.isComment())
          .map((child) => child.innerText())
          .join("")
      : "";
  if (options.encodeSpecialChars === false) {
    return result;
  } else {
    return this.encodeSpecialChars(result);
  }
}

export const TextBehavior = {
  text,
  innerText: text,
  toStr: text,

  toText(this: TextBehaviorHost, options: TextBehaviorOptions = {}): string {
    return TopLevel.Loofah!.removeExtraneousWhitespace(
      this.dup().scrubBang("newline-block-elements").text(options),
    );
  },
};

interface HtmlDocumentHost {
  children: NodeSet;
}

interface HtmlDocumentClass {
  removeCommentsBeforeHtmlElement<T extends HtmlDocumentHost>(doc: T): T;
}

export const HtmlDocumentBehavior = {
  ClassMethods: {
    parse<T extends HtmlDocumentHost>(this: HtmlDocumentClass, ...args: unknown[]): T {
      return this.removeCommentsBeforeHtmlElement(
        rbCallSuper(this, HtmlDocumentBehavior.ClassMethods.parse, ...args) as T,
      );
    },

    /** @internal */
    removeCommentsBeforeHtmlElement<T extends HtmlDocumentHost>(doc: T): T {
      doc.children.each((child) => {
        if (child.isComment()) child.unlink();
      });
      return doc;
    },
  },

  [included](base: object): void {
    extend(base, HtmlDocumentBehavior.ClassMethods);
  },

  serializeRoot(this: Document): Html5Node | null {
    return this.atXpath("/html/body") as Html5Node | null;
  },
};

type DocumentFragment = InstanceType<typeof XML.DocumentFragment>;

type HtmlDocumentKlass =
  | NonNullable<typeof TopLevel.Loofah>["HTML5"]["Document"]
  | NonNullable<typeof TopLevel.Loofah>["HTML4"]["Document"];

interface HtmlFragmentClass<D extends Document> {
  new (doc: D, tags: string | Uint8Array | null): DocumentFragment;
  documentKlass(): new () => D;
}

export const HtmlFragmentBehavior = {
  ClassMethods: {
    parse<D extends Document>(
      this: HtmlFragmentClass<D>,
      tags: string | Uint8Array | null,
      encoding: string | null = null,
    ): DocumentFragment {
      const doc = new (this.documentKlass())();

      encoding ??=
        typeof tags === "string" || tags instanceof Uint8Array ? rbObjEncoding(tags).name : "UTF-8";
      doc.encoding = encoding;

      return new this(doc, tags);
    },

    documentKlass(this: {
      prototype: DocumentFragment;
      _documentKlass?: HtmlDocumentKlass;
    }): HtmlDocumentKlass {
      if (Object.hasOwn(this, "_documentKlass")) return this._documentKlass!;

      const loofah = TopLevel.Loofah!;
      if (loofah.isHtml5Support() && (this as unknown) === loofah.HTML5.DocumentFragment) {
        return (this._documentKlass = loofah.HTML5.Document);
      } else if ((this as unknown) === loofah.HTML4.DocumentFragment) {
        return (this._documentKlass = loofah.HTML4.Document);
      } else {
        throw new ArgumentError(`unexpected class: ${rbInspect(this)}`);
      }
    },
  },

  [included](base: object): void {
    extend(base, HtmlFragmentBehavior.ClassMethods);
  },

  toString(this: DocumentFragment & { serializeRoot(): Node }): string {
    return this.serializeRoot().children.toString();
  },

  serialize(this: DocumentFragment): string {
    return this.toString();
  },

  serializeRoot(this: DocumentFragment): Node {
    return this.atXpath("./body") ?? this;
  },
};
