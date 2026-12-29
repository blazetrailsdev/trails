import type {
  XmlDocument as LibXmlDocument,
  XmlElement as LibXmlElement,
  XmlNode,
} from "libxml2-wasm";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { toS, rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";

import type { Node } from "../html5/node.js";
import { XML, Nokogiri } from "../namespaces.js";
import { nokoXmlNodeWrap } from "./node.js";
import { nokoXmlNodeSetWrap, NodeSet } from "./node-set.js";
import { Namespace } from "./namespace.js";
import {
  evaluate,
  toXPathString,
  type FunctionContext,
  type NodeKind,
  type Tree,
  type Value,
  type XPathFunction,
} from "./xpath/evaluator.js";
import { SyntaxError } from "./xpath/syntax-error.js";

const NOKOGIRI_PREFIX = "nokogiri";
const NOKOGIRI_URI = "http://www.nokogiri.org/default_ns/ruby/extensions_functions";
const NOKOGIRI_BUILTIN_PREFIX = "nokogiri-builtin";
const NOKOGIRI_BUILTIN_URI = "https://www.nokogiri.org/default_ns/ruby/builtins";
const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

class NamespaceNode<E> {
  constructor(
    readonly owner: E,
    readonly prefix: string | null,
    readonly href: string,
  ) {}
}

function namespaceNodes<E>(
  owner: E,
  inScope: Record<string, string>,
  previous: NamespaceNode<E>[] = [],
): NamespaceNode<E>[] {
  const node = (prefix: string | null, href: string) =>
    previous.find((ns) => ns.prefix === prefix && ns.href === href) ??
    new NamespaceNode(owner, prefix, href);
  const result = [node("xml", XML_NAMESPACE)];
  for (const [prefix, href] of Object.entries(inScope)) {
    if (prefix === "xml" || (prefix === "" && href === "")) continue;
    result.push(node(prefix === "" ? null : prefix, href));
  }
  return result;
}

class LibXmlRoot {
  constructor(readonly doc: LibXmlDocument) {}
}

type XPathNode = XmlNode | LibXmlRoot | NamespaceNode<LibXmlElement>;

const libXmlNamespaces = new WeakMap<LibXmlDocument, Map<number, NamespaceNode<LibXmlElement>[]>>();
const libXmlRoots = new WeakMap<LibXmlDocument, LibXmlRoot>();

function libXmlRoot(doc: LibXmlDocument): LibXmlRoot {
  let root = libXmlRoots.get(doc);
  if (root === undefined) libXmlRoots.set(doc, (root = new LibXmlRoot(doc)));
  return root;
}

function libXmlPtr(node: XmlNode): number {
  return (node as unknown as { _nodePtr: number })._nodePtr;
}

function libXmlType(node: XmlNode): number {
  return Nokogiri.LibXml2!.XmlTreeCommonStruct.type(libXmlPtr(node));
}

const LIBXML_TREE: Tree<XPathNode> = {
  kind(node): NodeKind {
    if (node instanceof NamespaceNode) return "namespace";
    if (node instanceof LibXmlRoot) return "root";
    switch (libXmlType(node)) {
      case XML.Node.ELEMENT_NODE:
        return "element";
      case XML.Node.ATTRIBUTE_NODE:
        return "attribute";
      case XML.Node.COMMENT_NODE:
        return "comment";
      case XML.Node.DOCUMENT_FRAG_NODE:
        return "fragment";
      case XML.Node.PI_NODE:
        return "processing-instruction";
      default:
        return "text";
    }
  },
  parent(node) {
    if (node instanceof LibXmlRoot) return null;
    if (node instanceof NamespaceNode) return node.owner;
    const libxml = Nokogiri.LibXml2!;
    const parent = libxml.XmlTreeCommonStruct.parent(libXmlPtr(node));
    if (!parent) return null;
    const { DOCUMENT_NODE, HTML_DOCUMENT_NODE } = XML.Node;
    const type = libxml.XmlTreeCommonStruct.type(parent);
    if (type === DOCUMENT_NODE || type === HTML_DOCUMENT_NODE) return libXmlRoot(node.doc);
    return libxml.createNode(parent);
  },
  contextParent(node) {
    const parent = LIBXML_TREE.parent(node);
    if (
      parent !== null ||
      node instanceof LibXmlRoot ||
      node instanceof NamespaceNode ||
      node instanceof Nokogiri.LibXml2!.XmlAttribute
    ) {
      return parent;
    }
    return LIBXML_TREE.kind(node) === "fragment" ? null : libXmlRoot(node.doc);
  },
  root(node) {
    if (node instanceof LibXmlRoot) return node;
    return libXmlRoot(node instanceof NamespaceNode ? node.owner.doc : node.doc);
  },
  children(node) {
    if (node instanceof NamespaceNode) return [];
    const libxml = Nokogiri.LibXml2!;
    const {
      ELEMENT_NODE,
      DOCUMENT_FRAG_NODE,
      ENTITY_REF_NODE,
      DTD_NODE,
      XINCLUDE_START,
      XINCLUDE_END,
    } = XML.Node;
    let ptr: number;
    if (node instanceof LibXmlRoot) ptr = (node.doc as unknown as { _ptr: number })._ptr;
    else if ([ELEMENT_NODE, DOCUMENT_FRAG_NODE].includes(libXmlType(node))) ptr = libXmlPtr(node);
    else return [];
    const children: XmlNode[] = [];
    let child = libxml.XmlTreeCommonStruct.children(ptr);
    for (; child; child = libxml.XmlTreeCommonStruct.next(child)) {
      const type = libxml.XmlTreeCommonStruct.type(child);
      if (![ENTITY_REF_NODE, DTD_NODE, XINCLUDE_START, XINCLUDE_END].includes(type)) {
        children.push(libxml.createNode(child));
      }
    }
    return children;
  },
  attributes(node) {
    return node instanceof Nokogiri.LibXml2!.XmlElement ? node.attrs : [];
  },
  namespaces(node) {
    if (!(node instanceof Nokogiri.LibXml2!.XmlElement)) return [];
    let byPtr = libXmlNamespaces.get(node.doc);
    if (byPtr === undefined) libXmlNamespaces.set(node.doc, (byPtr = new Map()));
    const namespaces = namespaceNodes(node, node.namespaces, byPtr.get(libXmlPtr(node)));
    byPtr.set(libXmlPtr(node), namespaces);
    return namespaces;
  },
  localName(node) {
    if (node instanceof NamespaceNode) return node.prefix ?? "";
    if (
      node instanceof Nokogiri.LibXml2!.XmlElement ||
      node instanceof Nokogiri.LibXml2!.XmlAttribute
    )
      return node.name;
    if (node instanceof LibXmlRoot || libXmlType(node) !== XML.Node.PI_NODE) return "";
    return Nokogiri.LibXml2!.XmlTreeCommonStruct.name_(libXmlPtr(node));
  },
  qualifiedName(node) {
    if (node instanceof NamespaceNode) return node.prefix ?? "";
    if (!(
      node instanceof Nokogiri.LibXml2!.XmlElement || node instanceof Nokogiri.LibXml2!.XmlAttribute
    ))
      return "";
    return node.prefix ? `${node.prefix}:${node.name}` : node.name;
  },
  namespaceUri(node) {
    if (!(
      node instanceof Nokogiri.LibXml2!.XmlElement || node instanceof Nokogiri.LibXml2!.XmlAttribute
    ))
      return null;
    return node.namespaceUri || null;
  },
  stringValue(node) {
    if (node instanceof LibXmlRoot) return node.doc.root.content ?? "";
    if (node instanceof NamespaceNode) return node.href;
    if (node instanceof Nokogiri.LibXml2!.XmlAttribute) return node.value;
    return node.content ?? "";
  },
  key(node) {
    if (node instanceof NamespaceNode) return node;
    return node instanceof LibXmlRoot ? node : libXmlPtr(node);
  },
};

interface ContextHost {
  readonly document: unknown;
  readonly _node: unknown;
}

function isBlankCh(c: string | undefined): boolean {
  return c === " " || c === "\t" || c === "\n" || c === "\r";
}

function cssClass(str: string, val: string): string | null {
  const valLen = val.length;
  if (valLen === 0) return str;

  let i = 0;
  while (i < str.length) {
    if (str[i] === val[0] && str.startsWith(val, i)) {
      const nextByte = str[i + valLen];

      if (nextByte === undefined || isBlankCh(nextByte)) {
        return str.slice(i);
      }
    }

    while (i < str.length && !isBlankCh(str[i])) {
      i++;
    }

    while (i < str.length && isBlankCh(str[i])) {
      i++;
    }
  }

  return null;
}

export class XPathContext {
  /** @perf 1.5x — PERMANENT */
  private static readonly functions = new Map<string, XPathFunction<XPathNode>>([
    [
      "css-class",
      (context, args) => {
        if (args.length !== 2) return XPathContext.arityError();
        const [hay, needle] = args.map((a) => toXPathString(context.tree, a));
        return cssClass(hay, needle) !== null;
      },
    ],
    [
      "local-name-is",
      (context, args) => {
        if (args.length !== 1) return XPathContext.arityError();
        return context.tree.localName(context.node) === toXPathString(context.tree, args[0]);
      },
    ],
  ]);

  private _document: unknown;
  private _node: XPathNode;
  private readonly _namespaces = new Map<string, string>();
  private readonly _variables = new Map<string, Value<XPathNode>>();

  constructor(node: ContextHost) {
    this._node = XPathContext.unwrap(node);
    this._document = node.document;

    this.registerNs(NOKOGIRI_PREFIX, NOKOGIRI_URI);
    this.registerNs(NOKOGIRI_BUILTIN_PREFIX, NOKOGIRI_BUILTIN_URI);
  }

  registerNamespaces(namespaces: Record<string, string | null>): void {
    for (const entry of Object.entries(namespaces)) {
      let key = entry[0];
      const value = entry[1];
      key = key.replace(/.*:/, "");

      this.registerNs(key, value);
    }
  }

  registerVariables(binds: Record<string, unknown> | null | undefined): void {
    if (binds == null) return;

    for (const entry of Object.entries(binds)) {
      let key: unknown = entry[0];
      const value = entry[1];
      key = toS(key);

      this.registerVariable(key as string, value);
    }
  }

  registerNs(prefix: string, uri: string | null): this {
    if (uri === null) this._namespaces.delete(prefix);
    else this._namespaces.set(prefix, uri);

    return this;
  }

  registerVariable(name: string, value: unknown): this {
    if (value == null) this._variables.delete(name);
    else this._variables.set(name, stringValue(value));

    return this;
  }

  evaluate(expression: string, handler: unknown = null): NodeSet | string | number | boolean {
    const value = evaluate(expression, {
      tree: LIBXML_TREE,
      node: this._node,
      namespaces: this._namespaces,
      variables: this._variables,
      lookupFunction: (name, namespaceUri) => {
        if (handler != null && rbObjRespondTo(handler, name)) {
          if (namespaceUri === null) {
            warn(
              `A custom XPath or CSS handler function named '${name}' is being invoked without a namespace. Please update your query to reference this function as 'nokogiri:${name}'. Invoking custom handler functions without a namespace is deprecated and will become an error in Nokogiri v1.17.0.`,
              { category: ":deprecated" },
            );
          }
          return (context, args) =>
            this.marshalFuncallAndReturnValues(
              { ...context, valueStack: [...args] },
              args.length,
              handler,
              name,
            );
        }
        return namespaceUri === NOKOGIRI_BUILTIN_URI ? XPathContext.functions.get(name) : undefined;
      },
    });

    return this.xpath2ruby(value);
  }

  set node(node: ContextHost) {
    this._node = XPathContext.unwrap(node);
    this._document = node.document;
  }

  private static unwrap(node: ContextHost): XPathNode {
    const libxml = Nokogiri.LibXml2!;
    const host = node._node as XmlNode;
    if (host instanceof libxml.XmlTreeNode || host instanceof libxml.XmlAttribute) return host;
    return libXmlRoot(host.doc);
  }

  private static arityError(): never {
    throw Object.assign(new SyntaxError("Invalid number of arguments"), { level: 2 });
  }

  private wrap(node: XPathNode): Node {
    if (node instanceof LibXmlRoot) return this._document as Node;
    if (node instanceof NamespaceNode) {
      return new Namespace(node, this._document) as unknown as Node;
    }
    return nokoXmlNodeWrap(null, libXmlPtr(node), this._document) as unknown as Node;
  }

  private xpath2ruby(value: Value<XPathNode>): NodeSet | string | number | boolean {
    if (Array.isArray(value)) {
      return nokoXmlNodeSetWrap(
        value.map((n) => this.wrap(n)),
        this._document,
      );
    }
    return value;
  }

  private marshalFuncallAndReturnValues(
    ctxt: FunctionContext<XPathNode> & { valueStack: Value<XPathNode>[] },
    argc: number,
    rbXpathHandler: unknown,
    methodName: string,
  ): Value<XPathNode> | null {
    const argv: unknown[] = new Array(argc);
    for (let j = argc - 1; j >= 0; --j) {
      argv[j] = this.xpath2ruby(ctxt.valueStack.pop()!);
    }

    const rbRetval = rbFSend(rbXpathHandler, methodName, ...argv);

    if (typeof rbRetval === "number") return rbRetval;
    if (typeof rbRetval === "bigint") return Number(rbRetval);
    if (typeof rbRetval === "string") return rbRetval;
    if (rbRetval === true) return true;
    if (rbRetval === false) return false;
    if (rbRetval == null) return null;
    if (Array.isArray(rbRetval)) {
      const rbNodeSet = new NodeSet(this._document, rbRetval as Node[]);
      return rbNodeSet.map((n) => (n as unknown as { _node: XPathNode })._node);
    }
    if (rbRetval instanceof NodeSet) {
      return rbRetval.map((n) => (n as unknown as { _node: XPathNode })._node);
    }
    throw new RuntimeError("Invalid return type");
  }
}

XML.XPathContext = XPathContext;
