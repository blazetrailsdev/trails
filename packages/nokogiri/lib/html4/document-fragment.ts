import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

import { HTML4 } from "../namespaces.js";
import type { Readable } from "../readable.js";
import type { Document as XmlDocument } from "../xml/document.js";
import { DocumentFragment as XmlDocumentFragment } from "../xml/document-fragment.js";
import { Node } from "../xml/node.js";
import { ParseOptions } from "../xml/parse-options.js";

/** @ts-expect-error TS2417: docs/porting/override-arity.md, "Override signature on the static side". */
export class DocumentFragment extends XmlDocumentFragment {
  static override parse(
    input: string | Uint8Array | Readable | null,
    encoding: string | null | { encoding?: string | null; options?: ParseOptions | number } = null,
    options: ParseOptions | number = ParseOptions.DEFAULT_HTML,
    block?: (options: ParseOptions) => void,
  ): DocumentFragment {
    if (encoding !== null && typeof encoding === "object") {
      ({ encoding = null, options = options } = encoding);
    }
    const doc = new HTML4.Document();

    if (rbObjRespondTo(input, "read")) {
      if (encoding != null && rbObjRespondTo(input, "setEncoding")) {
        (input as unknown as { setEncoding(encoding: string): void }).setEncoding(encoding);
      }
      input = (input as Readable).read();
    }

    if (typeof input === "string" || input instanceof Uint8Array) {
      const inputEncoding = rbObjEncoding(input);
      encoding ??= inputEncoding === Encoding.ASCII_8BIT ? "UTF-8" : inputEncoding.name;
    } else {
      encoding ??= "UTF-8";
    }

    doc.encoding = encoding;

    return new this(doc, input as string | Uint8Array | null, null, options, block);
  }

  constructor(
    document: XmlDocument | Node,
    input: string | Uint8Array | null = null,
    context: Node | null | { context?: Node | null; options?: ParseOptions | number } = null,
    options: ParseOptions | number = ParseOptions.DEFAULT_HTML,
    block?: (options: ParseOptions) => void,
  ) {
    super(document);
    if (input == null) return;
    if (context !== null && !(context instanceof Node)) {
      ({ context = null, options = options } = context);
    }

    if (typeof options === "number") options = new ParseOptions(options);
    this.parseOptions = options;
    if (block !== undefined) block(options);

    if (context) {
      const preexistingErrors = rbObjDup((document as XmlDocument).errors);
      /** @missingRailsCall parse — CONVERGEABLE nokogiri-xml-node-parse-in-context */
      const fragment = HTML4.DocumentFragment.parse(
        input instanceof Uint8Array
          ? Uint8Array.from([...b("<div>"), ...input, ...b("</div>")])
          : `<div>${input}</div>`,
        (document as XmlDocument).encoding ?? "ISO-8859-1",
        options,
      );
      const nodeSet = fragment.children;
      if (!nodeSet.isEmpty()) {
        (nodeSet.first() as Node).children.each((child) => {
          child.parent = this;
        });
      }
      this.errors = [...(document as XmlDocument).errors, ...fragment.errors].filter(
        (error) => !preexistingErrors.includes(error),
      );
    } else {
      const path = /^\s*?<body/im.test(new TextDecoder("latin1").decode(b(input)))
        ? "/html/body"
        : "/html/body/node()";

      const tempDoc = HTML4.Document.parse(
        input instanceof Uint8Array
          ? Uint8Array.from([...b("<html><body>"), ...input])
          : `<html><body>${input}`,
        null,
        (this.document as XmlDocument).encoding,
        options,
      );
      tempDoc.xpath(path).each((child) => {
        child.parent = this;
      });
      this.errors = tempDoc.errors;
    }
  }
}

HTML4.DocumentFragment = DocumentFragment;
