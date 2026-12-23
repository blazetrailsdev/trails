import { SAX } from "../../namespaces.js";
import type { Parser } from "./parser.js";

export class Document {
  xmldecl(_version: string | null, _encoding: string | null, _standalone: string | null): void {}

  startDocument(): void {}

  endDocument(): void {}

  startElement(_name: string, _attrs: ReadonlyArray<[string, string | null]> = []): void {}

  endElement(_name: string): void {}

  startElementNamespace(
    name: string,
    attrs: InstanceType<typeof Parser.Attribute>[] = [],
    prefix: string | null = null,
    _uri: string | null = null,
    ns: [string | null, string | null][] = [],
  ): void {
    name = [prefix, name].filter((x) => x != null).join(":");
    const attributes = [
      ...ns.map(([nsPrefix, nsUri]): [string, string | null] => [
        ["xmlns", nsPrefix].filter((x) => x != null).join(":"),
        nsUri,
      ]),
      ...attrs.map((attr): [string, string | null] => [
        [attr.prefix, attr.localname].filter((x) => x != null).join(":"),
        attr.value,
      ]),
    ];
    this.startElement(name, attributes);
  }

  endElementNamespace(
    name: string,
    prefix: string | null = null,
    _uri: string | null = null,
  ): void {
    this.endElement([prefix, name].filter((x) => x != null).join(":"));
  }

  characters(_string: string): void {}

  reference(_name: string, _content: string | null): void {}

  comment(_string: string): void {}

  warning(_string: string): void {}

  error(_string: string): void {}

  cdataBlock(_string: string): void {}

  processingInstruction(_name: string, _content: string | null): void {}
}

SAX.Document = Document;
