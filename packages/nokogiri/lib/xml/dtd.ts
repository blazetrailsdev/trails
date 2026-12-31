import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { Nokogiri, XML } from "../namespaces.js";
import type { AttributeDecl } from "./attribute-decl.js";
import type { ElementDecl } from "./element-decl.js";
import type { EntityDecl } from "./entity-decl.js";
import { Node, nokoXmlNodeWrap } from "./node.js";

/** @internal */
function elementCopier(
  cNode: number,
  [rbHash, rbDocument]: [Record<string, unknown>, unknown],
  cName: string,
): void {
  const rbNode = nokoXmlNodeWrap(null, cNode, rbDocument);

  rbHash[cName] = rbNode;
}

export class DTD extends Node {
  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override get elements(): Record<string, ElementDecl> | null {
    const libxml = Nokogiri.LibXml2!;
    const dtd = this.pointerId;

    if (!libxml.XmlDtdStruct.elements(dtd)) return null;

    const hash: Record<string, ElementDecl> = Object.create(null);

    libxml.xmlHashScan(libxml.XmlDtdStruct.elements(dtd), elementCopier, [hash, this.document]);

    return hash;
  }

  get entities(): Record<string, EntityDecl> | null {
    const libxml = Nokogiri.LibXml2!;
    const dtd = this.pointerId;

    if (!libxml.XmlDtdStruct.entities(dtd)) return null;

    const hash: Record<string, EntityDecl> = Object.create(null);

    libxml.xmlHashScan(libxml.XmlDtdStruct.entities(dtd), elementCopier, [hash, this.document]);

    return hash;
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override get attributes(): Record<string, AttributeDecl> {
    const libxml = Nokogiri.LibXml2!;
    const dtd = this.pointerId;

    const hash: Record<string, AttributeDecl> = Object.create(null);

    if (!libxml.XmlDtdStruct.attributes(dtd)) return hash;

    libxml.xmlHashScan(libxml.XmlDtdStruct.attributes(dtd), elementCopier, [hash, this.document]);

    return hash;
  }

  override keys(): string[] {
    return Object.keys(this.attributes);
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override each(block: (pair: [string, AttributeDecl]) => void): Record<string, AttributeDecl> {
    const attributes = this.attributes;
    for (const [key, value] of Object.entries(attributes)) {
      block([key, value]);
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

rbModUndefMethod(
  DTD,
  "attributeNodes",
  "values",
  "content",
  "namespace",
  "namespaceDefinitions",
  "line",
  "line=",
);

XML.DTD = DTD;
