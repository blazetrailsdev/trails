import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { Nokogiri, XML } from "../namespaces.js";
import type { AttributeDecl } from "./attribute-decl.js";
import { Node, nokoXmlNodeWrap } from "./node.js";

export class DTD extends Node {
  /** @missingRailsCall xmlHashScan — CONVERGEABLE nokogiri-libxml2-wasm-export-free-and-hash-scan */
  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override get attributes(): Record<string, AttributeDecl> {
    const libxml = Nokogiri.LibXml2!;
    const hash: Record<string, AttributeDecl> = {};

    for (
      let cNode = libxml.XmlTreeCommonStruct.children(this.pointerId);
      cNode;
      cNode = libxml.XmlTreeCommonStruct.next(cNode)
    ) {
      if (libxml.XmlTreeCommonStruct.type(cNode) !== Node.ATTRIBUTE_DECL) continue;
      hash[libxml.XmlTreeCommonStruct.name_(cNode)] = nokoXmlNodeWrap(
        null,
        cNode,
        this.document,
      ) as AttributeDecl;
    }

    return hash;
  }

  override keys(): string[] {
    return Object.keys(this.attributes);
  }

  override each(block: (pair: [string, never]) => void): Record<string, AttributeDecl> {
    const attributes = this.attributes;
    for (const [key, value] of Object.entries(attributes)) {
      block([key, value as never]);
    }
    return attributes;
  }

  isHtmlDtd(): boolean {
    return casecmp(this.name!, "html") === 0;
  }

  isHtml5Dtd(): boolean {
    return (
      this.isHtmlDtd() &&
      this.externalId == null &&
      (this.systemId == null || this.systemId === "about:legacy-compat")
    );
  }

  get systemId(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const dtd = this.pointerId;

    if (!libxml.XmlDtdStruct.SystemID(dtd)) return null;

    return libxml.UTF8ToString(libxml.XmlDtdStruct.SystemID(dtd));
  }

  get externalId(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const dtd = this.pointerId;

    if (!libxml.XmlDtdStruct.ExternalID(dtd)) return null;

    return libxml.UTF8ToString(libxml.XmlDtdStruct.ExternalID(dtd));
  }
}

rbModUndefMethod(DTD, "attributeNodes", "values", "content", "namespace", "namespaceDefinitions");

XML.DTD = DTD;
