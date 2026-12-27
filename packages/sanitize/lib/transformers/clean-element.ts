import { XML, type Node } from "@blazetrails/nokogiri";
import { Enumerable, isInclude } from "@blazetrails/ruby-compat/enumerable";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { Struct } from "@blazetrails/ruby-compat/struct";

import { Sanitize } from "../sanitize.js";
import { TEXT_CONTENT_ELEMENTS } from "./clean-comment.js";

type Removal = InstanceType<typeof CleanElement.Removal>;
type Whitespace = { before?: unknown; after?: unknown };

export class CleanElement {
  static readonly Removal = class Removal extends Struct.new(
    "parent",
    "previousSibling",
    "nextSibling",
  ) {
    declare parent: Node;
    declare previousSibling: Node | null;
    declare nextSibling: Node | null;
  };

  static readonly FOREIGN_NAMESPACE_ROOTS: Readonly<Record<string, string>> = Object.freeze({
    "http://www.w3.org/1998/Math/MathML": "math",
    "http://www.w3.org/2000/svg": "svg",
  });

  static readonly REGEX_DATA_ATTR =
    /^data-(?!xml)[a-z_][\w.\u00E0-\u00F6\u00F8-\u017F\u01DD-\u02AF-]*$/u;

  static readonly SELECT_CONTENT_MODEL: Readonly<Record<string, Set<string>>> = Object.freeze({
    optgroup: new Set(["option"]).freeze(),
    option: new Set<string>().freeze(),
    select: new Set(["hr", "optgroup", "option"]).freeze(),
  });

  static readonly UNESCAPED_TEXT_ELEMENTS: Set<string> = new Set(
    "iframe noembed noframes noscript plaintext script style xmp".split(" "),
  );

  static readonly UNESCAPED_TEXT_END_TAGS: Readonly<Record<string, RegExp>> = Object.freeze(
    Object.fromEntries(
      [...CleanElement.UNESCAPED_TEXT_ELEMENTS.difference(new Set(["plaintext"]))].map((name) => [
        name,
        new RegExp(`</${name}[\\t\\n\\f\\r />]`, "i"),
      ]),
    ),
  );

  static readonly UNSAFE_LIBXML_ATTRS_A: Set<string> = new Set(["name"]);

  static readonly UNSAFE_LIBXML_ATTRS_GLOBAL: Set<string> = new Set(["action", "href", "src"]);

  static readonly UNSAFE_LIBXML_ESCAPE_CHARS: Record<string, string> = { " ": "%20", '"': "%22" };

  static readonly UNSAFE_LIBXML_ESCAPE_REGEX = /[ "]/g;

  private readonly _addAttributes: Record<string, Record<string, unknown>>;
  private readonly _attributes: Record<string, Iterable<string>>;
  private readonly _elements: Iterable<string>;
  private readonly _protocols: Record<string, Record<string, Iterable<string>>>;
  private readonly _removeAllContents: boolean = false;
  private readonly _removeElementContents = new Set<string>();
  private readonly _whitespaceElements: Record<string, Whitespace> = {};

  constructor(config: Record<string, unknown>) {
    this._addAttributes = config.addAttributes as typeof this._addAttributes;
    this._attributes = rbObjDup(config.attributes as typeof this._attributes);
    this._elements = config.elements as Iterable<string>;
    this._protocols = config.protocols as typeof this._protocols;

    for (const [elementName, attrs] of Object.entries(this._attributes)) {
      if (!(elementName === ":all")) {
        this._attributes[elementName] = new Set(attrs).merge(this._attributes[":all"] ?? []);
      }
    }

    if (config.whitespaceElements instanceof globalThis.Set) {
      for (const element of config.whitespaceElements) {
        hashAset(this._whitespaceElements, element, { before: " ", after: " " });
      }
    } else {
      this._whitespaceElements = config.whitespaceElements as Record<string, Whitespace>;
    }

    if (
      Array.isArray(config.removeContents) ||
      config.removeContents instanceof globalThis.Set ||
      rbObjIsKindOf(config.removeContents, Enumerable)
    ) {
      this._removeElementContents.merge(
        [...(config.removeContents as Iterable<unknown>)].map((name) => rbObjAsString(name)),
      );
    } else {
      this._removeAllContents = rtest(config.removeContents);
    }
  }

  call(env: { isAllowlisted?: boolean; node: Node; nodeName: string }): Removal | void {
    const node = env.node;
    if (node.type !== XML.Node.ELEMENT_NODE) return;

    const name = env.nodeName;
    const parent = node.parent;

    if (
      parent === null &&
      node.namespace !== null &&
      hashAref(CleanElement.FOREIGN_NAMESPACE_ROOTS, node.namespace.href) !== name
    ) {
      node.namespace = null;
    }

    const forceRemove =
      this.isOrphanedForeignElement(node, name, parent) ||
      this.isUnsupportedNamespace(node) ||
      this.isInvalidSelectDescendant(name, parent) ||
      this.isTextContentElement(parent);

    if (env.isAllowlisted && !forceRemove) return;

    if (parent === null && !isInclude(this._elements, name)) {
      if (
        this._removeAllContents ||
        this._removeElementContents.has(name) ||
        CleanElement.UNESCAPED_TEXT_ELEMENTS.has(name) ||
        Object.values(CleanElement.FOREIGN_NAMESPACE_ROOTS).includes(name)
      ) {
        node.children.unlink();
      }

      node.attributeNodes.forEach((attr) => attr.unlink());
      return;
    }

    if ((forceRemove || !isInclude(this._elements, name)) && parent !== null) {
      const removal = new CleanElement.Removal(parent, node.previousSibling, node.nextSibling);

      if (Object.hasOwn(this._whitespaceElements, name)) {
        node.addPreviousSibling(
          new XML.Text(rbObjAsString(this._whitespaceElements[name].before), node.document),
        );

        if (!node.children.isEmpty()) {
          node.addNextSibling(
            new XML.Text(rbObjAsString(this._whitespaceElements[name].after), node.document),
          );
        }
      }

      if (!node.children.isEmpty()) {
        if (this._removeAllContents || this._removeElementContents.has(name)) {
          node.children.unlink();
        } else {
          node.addPreviousSibling(node.children);
        }
      }

      node.attributeNodes.forEach((attr) => attr.unlink());
      node.unlink();
      return removal;
    }

    const attrAllowlist = (hashAref(this._attributes, name) ??
      this._attributes[":all"] ??
      null) as Iterable<string> | null;

    if (attrAllowlist === null) {
      node.attributeNodes.forEach((attr) => attr.unlink());
    } else {
      const allowDataAttributes = isInclude(attrAllowlist, ":data");

      for (const attr of node.attributeNodes) {
        const attrName = attr.name.toLowerCase();

        if (!isInclude(attrAllowlist, attrName)) {
          if (!(
            allowDataAttributes &&
            attrName.startsWith("data-") &&
            CleanElement.REGEX_DATA_ATTR.test(attrName)
          )) {
            attr.unlink();
            continue;
          }
        }

        if (
          Object.hasOwn(this._protocols, name) &&
          Object.hasOwn(this._protocols[name], attrName)
        ) {
          const attrProtocols = this._protocols[name][attrName];

          const match = Sanitize.REGEX_PROTOCOL.exec(attr.value);
          if (match) {
            if (!isInclude(attrProtocols, match[1].toLowerCase())) {
              attr.unlink();
              continue;
            }
          } else {
            if (!isInclude(attrProtocols, ":relative")) {
              attr.unlink();
              continue;
            }
          }

          attr.value = strip(attr.value);
        }

        if (
          CleanElement.UNSAFE_LIBXML_ATTRS_GLOBAL.has(attrName) ||
          (name === "a" && CleanElement.UNSAFE_LIBXML_ATTRS_A.has(attrName))
        ) {
          attr.value = attr.value.replace(
            CleanElement.UNSAFE_LIBXML_ESCAPE_REGEX,
            (char) => CleanElement.UNSAFE_LIBXML_ESCAPE_CHARS[char],
          );
        }
      }
    }

    if (Object.hasOwn(this._addAttributes, name)) {
      for (const [key, val] of Object.entries(this._addAttributes[name])) node.set(key, val);
    }

    switch (name) {
      case "iframe":
        if (!node.children.isEmpty()) {
          node.children.each((child) => {
            child.unlink();
          });
        }
        break;

      case "meta":
        if (node.hasAttribute("charset") && node.get("charset")!.toLowerCase() !== "utf-8") {
          node.set("charset", "utf-8");
        }

        if (
          node.hasAttribute("http-equiv") &&
          node.hasAttribute("content") &&
          node.get("http-equiv")!.toLowerCase() === "content-type" &&
          /;[ \t\r\n\f\v]*charset[ \t\r\n\f\v]*=[ \t\r\n\f\v]*(?!utf-8)/.test(
            node.get("content")!.toLowerCase(),
          )
        ) {
          node.set(
            "content",
            node
              .get("content")!
              .replace(/;[ \t\r\n\f\v]*charset[ \t\r\n\f\v]*=[^\n]+$/, ";charset=utf-8"),
          );
        }
        break;

      case "noscript":
        node.children.unlink();
        node.unlink();
        break;
    }
  }

  /** @internal */
  protected isInvalidSelectDescendant(name: string, parent: Node | null): boolean {
    if (!(
      parent?.isElement() &&
      Object.hasOwn(CleanElement.SELECT_CONTENT_MODEL, parent.name!.toLowerCase())
    ))
      return false;
    if (Object.hasOwn(CleanElement.FOREIGN_NAMESPACE_ROOTS, parent.namespace?.href ?? ""))
      return false;

    return !CleanElement.SELECT_CONTENT_MODEL[parent.name!.toLowerCase()].has(name);
  }

  /** @internal */
  protected isOrphanedForeignElement(node: Node, name: string, parent: Node | null): boolean {
    const rootName = hashAref(CleanElement.FOREIGN_NAMESPACE_ROOTS, node.namespace?.href);
    if (rootName === null || name === rootName) return false;

    return !(
      parent?.isElement() &&
      Object.hasOwn(CleanElement.FOREIGN_NAMESPACE_ROOTS, parent.namespace?.href ?? "")
    );
  }

  /** @internal */
  protected isTextContentElement(parent: Node | null): boolean {
    return !!parent?.isElement() && TEXT_CONTENT_ELEMENTS.has(parent.name!.toLowerCase());
  }

  /** @internal */
  protected isUnsupportedNamespace(node: Node): boolean {
    const namespace = node.namespace;
    return (
      namespace !== null && !Object.hasOwn(CleanElement.FOREIGN_NAMESPACE_ROOTS, namespace.href)
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => CleanElement, null, "Sanitize::Transformers::CleanElement"],
  [() => CleanElement, "Removal", "Sanitize::Transformers::CleanElement::Removal"],
]);
