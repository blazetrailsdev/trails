import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { isParse5Node, parse5PointerId } from "./node/parse5.js";
import { Nokogiri, XML } from "../namespaces.js";
import { Namespace } from "./namespace.js";
import type { Document } from "./document.js";
import { Node, nodeCaches, nokoXmlDocumentPinNode } from "./node.js";

interface AttrStruct {
  readonly name: string;
  value: string;
  readonly prefix?: string;
  readonly namespace?: string;
}

export class Attr extends Node {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare readonly _node: AttrStruct;

  constructor(
    _node: AttrStruct,
    document: unknown = null,
    /**
     * @internal
     * @noRailsEquivalent PERMANENT
     */
    readonly _parent: { attrs: AttrStruct[] } | null = null,
  ) {
    super(_node, document);
  }

  get pointerId(): number {
    const ptr = (this._node as { _nodePtr?: number })._nodePtr;
    return ptr ?? parse5PointerId(this._node);
  }

  get name(): string {
    return this._node.name;
  }

  set name(newName: string) {
    if (isParse5Node(this._node)) {
      Object.assign(this._node, { name: stringValueCStr(newName) });
      return;
    }
    super.name = newName;
  }

  get nodeName(): string {
    return this._node.name;
  }

  get namespace(): Namespace | null {
    const { prefix, namespace } = this._node;
    if (!prefix) return null;
    return new Namespace({ prefix, href: namespace ?? "" }, this.document);
  }

  get content(): string {
    return this._node.value;
  }

  set content(value: string | null) {
    this.value = value;
  }

  get value(): string {
    return this.content;
  }

  set value(content: string | null) {
    if (isParse5Node(this._node)) {
      this._node.value = content ?? "";
      return;
    }
    const libxml = Nokogiri.LibXml2!;
    const attr = this.pointerId;

    let cur = libxml.XmlTreeCommonStruct.children(attr);
    while (cur) {
      const next = libxml.XmlTreeCommonStruct.next(cur);
      if (nodeCaches.get(this.document as object)?.has(cur)) {
        libxml.xmlUnlinkNode(cur);
        nokoXmlDocumentPinNode(cur);
      }
      cur = next;
    }

    if (content == null) {
      libxml.xmlNodeSetContent(attr, "");
    } else {
      const value = libxml.xmlEncodeEntitiesReentrant(
        libxml.XmlTreeCommonStruct.doc(attr),
        stringValueCStr(content),
      );

      if (value.length === 0) {
        libxml.xmlNodeSetContent(attr, "");

        libxml.xmlAddChild(attr, libxml.xmlNewDocText(libxml.XmlTreeCommonStruct.doc(attr), value));
      } else {
        libxml.xmlNodeSetContent(attr, value);
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE nokogiri-gumbo-builds-libxml-tree
   */
  protected override initializeCopyWithArgs(
    rbOther: Node,
    rbLevel: number,
    rbNewParentDoc: Document,
  ): this {
    Object.assign(this, { _parent: null });
    return super.initializeCopyWithArgs(rbOther, rbLevel, rbNewParentDoc);
  }

  override unlink(): this {
    if (this._parent == null) return super.unlink();
    const attrs = this._parent?.attrs;
    const index = attrs ? attrs.indexOf(this._node) : -1;
    if (index >= 0) attrs.splice(index, 1);
    return this;
  }

  override toString(): string {
    return this.content;
  }

  /** @internal */
  protected override inspectAttributes(): string[] {
    return ["name", "namespace", "value"];
  }
}

XML.Attr = Attr;
