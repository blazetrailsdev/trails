import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";

import { HTML4, Nokogiri, XML } from "../namespaces.js";
import { Document as XmlDocument, wrappedCDocument } from "../xml/document.js";
import { Element } from "../xml/element.js";
import type { Node } from "../xml/node.js";
import { Text } from "../xml/text.js";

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

  /** @internal */
  private setMetadataElement(element: Node): void {
    let head: Node | null;
    let html: Node | null;
    let first: Node | undefined;
    if ((head = this.atXpath("//head"))) {
      head.addChild(element);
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
}

HTML4.Document = Document;
