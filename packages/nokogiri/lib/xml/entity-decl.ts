import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import { Nokogiri, XML } from "../namespaces.js";
import type { Document } from "./document.js";
import { Node } from "./node.js";

export class EntityDecl extends Node {
  static readonly INTERNAL_GENERAL = 1;
  static readonly EXTERNAL_GENERAL_PARSED = 2;
  static readonly EXTERNAL_GENERAL_UNPARSED = 3;
  static readonly INTERNAL_PARAMETER = 4;
  static readonly EXTERNAL_PARAMETER = 5;
  static readonly INTERNAL_PREDEFINED = 6;

  // @ts-expect-error TS2377 entity_decl.rb:13-15 self.new omits super
  constructor(
    name: string | null,
    doc: Document,
    ...args: [
      type?: number | null,
      externalId?: string | null,
      systemId?: string | null,
      content?: string | null,
    ]
  ) {
    return doc.createEntity(name, ...args);
  }

  get originalContent(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (!libxml.XmlEntityStruct.orig(node)) return null;

    return libxml.UTF8ToString(libxml.XmlEntityStruct.orig(node));
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override get content(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (!libxml.XmlEntityStruct.content(node)) return null;

    return libxml.UTF8ToString(
      libxml.XmlEntityStruct.content(node),
      libxml.XmlEntityStruct.length(node),
      true,
    );
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override set content(string: unknown) {
    super.content = string;
  }

  get entityType(): number {
    const node = this.pointerId;

    return Nokogiri.LibXml2!.XmlEntityStruct.etype(node);
  }

  get externalId(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (!libxml.XmlEntityStruct.ExternalID(node)) return null;

    return libxml.UTF8ToString(libxml.XmlEntityStruct.ExternalID(node));
  }

  get systemId(): string | null {
    const libxml = Nokogiri.LibXml2!;
    const node = this.pointerId;

    if (!libxml.XmlEntityStruct.SystemID(node)) return null;

    return libxml.UTF8ToString(libxml.XmlEntityStruct.SystemID(node));
  }

  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["toString"];
  }
}

rbModUndefMethod(
  EntityDecl,
  "attributeNodes",
  "attributes",
  "namespace",
  "namespaceDefinitions",
  "line",
  "line=",
);

XML.EntityDecl = EntityDecl;
