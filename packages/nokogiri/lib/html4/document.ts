import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { Encoding } from "@blazetrails/ruby-compat/encoding";

import { XPathVisitor } from "../css/xpath-visitor.js";
import { HTML4, Nokogiri, XML } from "../namespaces.js";
import {
  nokoIoCallbacks,
  nokoIoReadRaiseException,
  nokoIoReadResetException,
  nokoIoReadTakeException,
  type Readable,
} from "../readable.js";
import { Document as XmlDocument, nokoXmlDocumentWrap, wrappedCDocument } from "../xml/document.js";
import { Element } from "../xml/element.js";
import type { Node } from "../xml/node.js";
import { SaveOptions } from "../xml/node/save-options.js";
import { ParseOptions } from "../xml/parse-options.js";
import {
  nokoErrorArrayPusher,
  nokoStructuredErrorFuncRestore,
  nokoStructuredErrorFuncSaveAndSet,
  SyntaxError,
} from "../xml/syntax-error.js";
import { Text } from "../xml/text.js";
import type { DocumentFragment } from "./document-fragment.js";
import { EncodingReader } from "./encoding-reader.js";

export class Document extends XmlDocument {
  constructor(uri: string | null = null, externalId: string | null = null, ..._rest: unknown[]) {
    wrappedCDocument.current ??= Nokogiri.LibXml2!.htmlNewDoc(
      uri == null ? null : stringValueCStr(uri),
      externalId == null ? null : stringValueCStr(externalId),
    );
    super();
  }

  get metaEncoding(): string | null {
    let meta: Node | null;
    if ((meta = this.atXpath("//meta[@charset]"))) {
      return meta.get("charset");
    } else if ((meta = this.metaContentType())) {
      return /charset\s*=\s*([\w-]+)/i.exec(meta.get("content")!)?.[1] ?? null;
    }
    return null;
  }

  set metaEncoding(encoding: string) {
    let meta: Node | null;
    if ((meta = this.metaContentType())) {
      meta.set("content", `text/html; charset=${encoding}`);
    } else if ((meta = this.atXpath("//meta[@charset]"))) {
      meta.set("charset", encoding);
    } else {
      meta = new XML.Node("meta", this);
      const dtd = this.internalSubset;
      if (dtd && dtd.isHtml5Dtd()) {
        meta.set("charset", encoding);
      } else {
        meta.set("http-equiv", "Content-Type");
        meta.set("content", `text/html; charset=${encoding}`);
      }

      const head = this.atXpath("//head");
      if (head) {
        head.prependChild(meta);
      } else {
        this.setMetadataElement(meta);
      }
    }
  }

  /** @internal */
  private metaContentType(): Node | null {
    return (
      this.xpath("//meta[@http-equiv and boolean(@content)]")
        .toA()
        .find((node) => /^Content-Type$/i.test(node.get("http-equiv")!)) ?? null
    );
  }

  get title(): string | null {
    const title = this.atXpath("//title");
    return title && title.innerText();
  }

  set title(text: string) {
    const tnode = new Text(text, this);
    let title: Node | null;
    if ((title = this.atXpath("//title"))) {
      title.children = tnode;
      return;
    }

    title = new XML.Node("title", this).append(tnode) as Node;
    let head: Node | null;
    let meta: Node | null;
    if ((head = this.atXpath("//head"))) {
      head.append(title);
    } else if ((meta = this.atXpath("//meta[@charset]") ?? this.metaContentType())) {
      meta.addNextSibling(title);
    } else {
      this.setMetadataElement(title);
    }
  }

  /** @internal */
  private setMetadataElement(element: Node): void {
    let head: Node | null;
    let html: Node | null;
    let first: Node | undefined;
    if ((head = this.atXpath("//head"))) {
      head.append(element);
    } else if ((html = this.atXpath("//html"))) {
      head = html.prependChild(new XML.Node("head", this)) as Node;
      head.prependChild(element);
    } else if (
      (first = this.children.toA().find((node) => node instanceof Element || node instanceof Text))
    ) {
      first.addPreviousSibling(element);
    } else {
      html = this.addChild(new XML.Node("html", this)) as Node;
      head = html.addChild(new XML.Node("head", this)) as Node;
      head.prependChild(element);
    }
  }

  override serialize(
    options: { saveWith?: number; encoding?: string | null; indent?: number } = {},
  ): string {
    options.saveWith ??= SaveOptions.DEFAULT_HTML;
    return super.serialize(options);
  }

  override fragment(tags: string | Uint8Array | null = null): DocumentFragment {
    return new HTML4.DocumentFragment(this, tags, this.root);
  }

  override xpathDoctype(): XPathVisitor["doctype"] {
    return XPathVisitor.DoctypeConfig.HTML4;
  }

  static override parse(
    input: string | Uint8Array | Readable | Pathname | null,
    url:
      | string
      | null
      | { url?: string | null; encoding?: string | null; options?: ParseOptions | number } = null,
    encoding: string | null = null,
    options: ParseOptions | number = ParseOptions.DEFAULT_HTML,
    block?: (options: ParseOptions) => void,
  ): Document {
    if (url !== null && typeof url === "object") {
      ({ url = null, encoding = encoding, options = options } = url);
    }
    if (typeof options === "number") options = new ParseOptions(options);
    if (block !== undefined) block(options);

    url ??= rbObjRespondTo(input, "path")
      ? (input as unknown as { path(): string | null }).path()
      : null;

    if (typeof input === "string" || input instanceof Uint8Array) {
      if (rbObjEncoding(input) !== Encoding.ASCII_8BIT) {
        encoding ??= rbObjEncoding(input).name;
      }
    }

    if (rbObjRespondTo(input, "read")) {
      if (input instanceof Pathname) {
        const file = input.expandPath().open();
        input = file as unknown as Readable;
        url ??= file.path();
      }

      if (encoding == null) {
        input = new EncodingReader(input as Readable);
        try {
          return this.readIo(input, url, encoding, options.toI());
        } catch (e) {
          if (!(e instanceof EncodingReader.EncodingFound)) throw e;
          encoding = e.foundEncoding;
        }
      }
      return this.readIo(input as Readable, url, encoding, options.toI());
    }

    if (input == null || (input as string | Uint8Array).length === 0) {
      const doc = new this();
      if (encoding != null) doc.encoding = encoding;
      return doc;
    }

    encoding ??= EncodingReader.detectEncoding(input as string | Uint8Array);

    return this.readMemory(input as string | Uint8Array, url, encoding, options.toI());
  }

  static override readIo(
    rbIo: Readable,
    rbUrl: string | null,
    rbEncoding: string | null,
    options: number,
  ): Document {
    const libxml = Nokogiri.LibXml2!;
    const handlerState = { userData: 0, handler: 0 };
    const rbErrorList: SyntaxError[] = [];
    const cUrl = rbUrl == null ? null : stringValueCStr(rbUrl);
    const cEncoding = rbEncoding == null ? null : stringValueCStr(rbEncoding);

    nokoStructuredErrorFuncSaveAndSet(handlerState, rbErrorList, nokoErrorArrayPusher);

    nokoIoReadResetException();
    const cDoc = libxml.htmlReadIO(...nokoIoCallbacks(rbIo), cUrl, cEncoding, options);
    const rbIoReadException = nokoIoReadTakeException();

    nokoStructuredErrorFuncRestore(handlerState);

    if (rbIoReadException !== null) {
      libxml.xmlFreeDoc(cDoc);
      nokoIoReadRaiseException(rbIoReadException);
    }

    if ("encodingFound" in rbIo) {
      const { encodingFound } = rbIo;
      if (encodingFound != null) {
        libxml.xmlFreeDoc(cDoc);
        throw encodingFound;
      }
    }

    if (!cDoc || (!(options & ParseOptions.RECOVER) && rbErrorList.length > 0)) {
      libxml.xmlFreeDoc(cDoc);

      const rbError = rbErrorList[0];
      if (rbError === undefined) {
        throw new RuntimeError("Could not parse document");
      } else {
        throw new SyntaxError(
          `Parser without recover option encountered error or warning: ${rbError.toString()}`,
        );
      }
    }

    const rbDoc = nokoXmlDocumentWrap(this, cDoc);
    rbDoc.errors = rbErrorList;
    return rbDoc;
  }

  static override readMemory(
    rbHtml: string | Uint8Array,
    rbUrl: string | null,
    rbEncoding: string | null,
    options: number,
  ): Document {
    const libxml = Nokogiri.LibXml2!;
    const handlerState = { userData: 0, handler: 0 };
    const rbErrorList: SyntaxError[] = [];
    const cUrl = rbUrl == null ? null : stringValueCStr(rbUrl);
    const cEncoding = rbEncoding == null ? null : stringValueCStr(rbEncoding);

    nokoStructuredErrorFuncSaveAndSet(handlerState, rbErrorList, nokoErrorArrayPusher);

    const cDoc = libxml.htmlReadMemory(rbHtml, cUrl, cEncoding, options);

    nokoStructuredErrorFuncRestore(handlerState);

    if (!cDoc || (!(options & ParseOptions.RECOVER) && rbErrorList.length > 0)) {
      libxml.xmlFreeDoc(cDoc);

      const rbError = rbErrorList[0];
      if (rbError === undefined) {
        throw new RuntimeError("Could not parse document");
      } else {
        throw new SyntaxError(
          `Parser without recover option encountered error or warning: ${rbError.toString()}`,
        );
      }
    }

    const rbDoc = nokoXmlDocumentWrap(this, cDoc);
    rbDoc.errors = rbErrorList;
    return rbDoc;
  }
}

HTML4.Document = Document;
