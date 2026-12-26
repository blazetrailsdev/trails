import type { DefaultTreeAdapterMap } from "parse5";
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
import { Attr } from "./attr.js";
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

type Parse5Node = DefaultTreeAdapterMap["node"];
type Parse5Element = DefaultTreeAdapterMap["element"];
type Parse5Attr = Parse5Element["attrs"][number];

const NOKOGIRI_PREFIX = "nokogiri";
const NOKOGIRI_URI = "http://www.nokogiri.org/default_ns/ruby/extensions_functions";
const NOKOGIRI_BUILTIN_PREFIX = "nokogiri-builtin";
const NOKOGIRI_BUILTIN_URI = "https://www.nokogiri.org/default_ns/ruby/builtins";
const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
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

class Parse5AttrNode {
  constructor(
    readonly owner: Parse5Element | null,
    readonly attr: Parse5Attr,
  ) {}

  get name(): string {
    return this.attr.name;
  }

  get value(): string {
    return this.attr.value;
  }
}

type Parse5XPathNode = Parse5Node | Parse5AttrNode | NamespaceNode<Parse5Element>;

const parse5Attrs = new WeakMap<Parse5Element, Parse5AttrNode[]>();
const parse5Namespaces = new WeakMap<Parse5Element, NamespaceNode<Parse5Element>[]>();

function isParse5Attr(node: Parse5XPathNode): node is Parse5AttrNode {
  return node instanceof Parse5AttrNode;
}

function parse5InScopeNamespaces(element: Parse5Element): Record<string, string> {
  const inScope: Record<string, string> = {};
  for (let n: Parse5Node | null = element; n !== null && "tagName" in n; n = n.parentNode) {
    for (const attr of n.attrs) {
      let prefix: string | null = null;
      if (attr.prefix === "xmlns") prefix = attr.name;
      else if (attr.name === "xmlns") prefix = "";
      else if (attr.name.startsWith("xmlns:")) prefix = attr.name.slice(6);
      if (prefix !== null && !Object.hasOwn(inScope, prefix)) inScope[prefix] = attr.value;
    }
    for (const ns of (n as { nsDef?: { prefix: string | null; href: string }[] }).nsDef ?? []) {
      const prefix = ns.prefix ?? "";
      if (!Object.hasOwn(inScope, prefix)) inScope[prefix] = ns.href;
    }
  }
  return inScope;
}

/** @perf 1.1x — PERMANENT */
function parse5Children(node: Parse5Node): Parse5Node[] | null {
  const { childNodes, content } = node as {
    childNodes?: Parse5Node[];
    content?: { childNodes: Parse5Node[] };
  };
  if (childNodes === undefined) return null;
  const children = content === undefined ? childNodes : childNodes.concat(content.childNodes);
  return children.filter((c) => c.nodeName !== "#documentType");
}

const PARSE5_TREE: Tree<Parse5XPathNode> = {
  kind(node): NodeKind {
    if (node instanceof NamespaceNode) return "namespace";
    if (isParse5Attr(node)) return "attribute";
    if (node.nodeName === "#text") return "text";
    if (node.nodeName === "#comment") return "comment";
    if ("tagName" in node) return "element";
    return "root";
  },
  parent(node) {
    if (isParse5Attr(node) || node instanceof NamespaceNode) return node.owner;
    return (node as { parentNode?: Parse5Node | null }).parentNode ?? null;
  },
  contextParent(node) {
    return PARSE5_TREE.parent(node);
  },
  root(node) {
    let n = node;
    for (let p = PARSE5_TREE.parent(n); p !== null; p = PARSE5_TREE.parent(n)) n = p;
    return n;
  },
  children(node) {
    return isParse5Attr(node) || node instanceof NamespaceNode ? null : parse5Children(node);
  },
  attributes(node) {
    if (isParse5Attr(node) || node instanceof NamespaceNode || !("tagName" in node)) return [];
    let attrs = parse5Attrs.get(node);
    if (
      attrs?.length !== node.attrs.length ||
      attrs.some(({ attr }, i) => attr !== node.attrs[i])
    ) {
      attrs = node.attrs.map((attr) => new Parse5AttrNode(node, attr));
      parse5Attrs.set(node, attrs);
    }
    return attrs;
  },
  namespaces(node) {
    if (isParse5Attr(node) || node instanceof NamespaceNode || !("tagName" in node)) return [];
    const namespaces = namespaceNodes(
      node,
      parse5InScopeNamespaces(node),
      parse5Namespaces.get(node),
    );
    parse5Namespaces.set(node, namespaces);
    return namespaces;
  },
  localName(node) {
    if (node instanceof NamespaceNode) return node.prefix ?? "";
    if (isParse5Attr(node)) return node.attr.name.replace(/^.*:/, "");
    return "tagName" in node ? node.tagName : "";
  },
  qualifiedName(node) {
    if (node instanceof NamespaceNode) return node.prefix ?? "";
    if (isParse5Attr(node))
      return node.attr.prefix ? `${node.attr.prefix}:${node.attr.name}` : node.attr.name;
    return "tagName" in node ? node.tagName : "";
  },
  namespaceUri(node) {
    if (node instanceof NamespaceNode) return null;
    if (isParse5Attr(node)) return node.attr.namespace ?? null;
    if (!("tagName" in node)) return null;
    return node.namespaceURI === HTML_NAMESPACE ? null : node.namespaceURI;
  },
  stringValue(node) {
    if (node instanceof NamespaceNode) return node.href;
    if (isParse5Attr(node)) return node.attr.value;
    if (node.nodeName === "#text") return (node as { value: string }).value;
    if (node.nodeName === "#comment") return (node as { data: string }).data;
    return (parse5Children(node) ?? [])
      .map((c) => (c.nodeName === "#comment" ? "" : PARSE5_TREE.stringValue(c)))
      .join("");
  },
  key(node) {
    return node;
  },
};

class LibXmlRoot {
  constructor(readonly doc: LibXmlDocument) {}
}

type LibXmlXPathNode = XmlNode | LibXmlRoot | NamespaceNode<LibXmlElement>;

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

function isLibXmlFragment(node: XmlNode): boolean {
  return (
    Nokogiri.LibXml2!.XmlTreeCommonStruct.type(libXmlPtr(node)) === XML.Node.DOCUMENT_FRAG_NODE
  );
}

const LIBXML_TREE: Tree<LibXmlXPathNode> = {
  kind(node): NodeKind {
    if (node instanceof NamespaceNode) return "namespace";
    if (node instanceof LibXmlRoot) return "root";
    if (node instanceof Nokogiri.LibXml2!.XmlAttribute) return "attribute";
    if (node instanceof Nokogiri.LibXml2!.XmlElement) return "element";
    if (node instanceof Nokogiri.LibXml2!.XmlComment) return "comment";
    if (isLibXmlFragment(node)) return "fragment";
    if (node.eval("boolean(self::processing-instruction())") === true) {
      return "processing-instruction";
    }
    return "text";
  },
  parent(node) {
    if (node instanceof LibXmlRoot) return null;
    if (node instanceof NamespaceNode) return node.owner;
    if (isLibXmlFragment(node)) return null;
    const libxml = Nokogiri.LibXml2!;
    const parent = libxml.XmlTreeCommonStruct.parent(libXmlPtr(node));
    if (parent && libxml.XmlTreeCommonStruct.type(parent) === XML.Node.DOCUMENT_FRAG_NODE) {
      return libxml.createNode(parent);
    }
    return node.parent ?? (parent ? libXmlRoot(node.doc) : null);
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
    return isLibXmlFragment(node) ? null : libXmlRoot(node.doc);
  },
  root(node) {
    if (node instanceof LibXmlRoot) return node;
    return libXmlRoot(node instanceof NamespaceNode ? node.owner.doc : node.doc);
  },
  children(node) {
    if (node instanceof LibXmlRoot) {
      const libxml = Nokogiri.LibXml2!;
      const { DTD_NODE, XINCLUDE_START, XINCLUDE_END } = XML.Node;
      const children: XmlNode[] = [];
      for (
        let child = libxml.XmlTreeCommonStruct.children(
          (node.doc as unknown as { _ptr: number })._ptr,
        );
        child;
        child = libxml.XmlTreeCommonStruct.next(child)
      ) {
        const type = libxml.XmlTreeCommonStruct.type(child);
        if (![DTD_NODE, XINCLUDE_START, XINCLUDE_END].includes(type)) {
          children.push(libxml.createNode(child));
        }
      }
      return children;
    }
    if (node instanceof NamespaceNode) return [];
    if (!(node instanceof Nokogiri.LibXml2!.XmlElement || isLibXmlFragment(node))) return [];
    return node.find("node()");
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
    if (node instanceof LibXmlRoot || isLibXmlFragment(node)) return "";
    return node.eval("local-name()") as string;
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
    if (node instanceof LibXmlRoot) return node.doc.root.content;
    if (node instanceof NamespaceNode) return node.href;
    if (node instanceof Nokogiri.LibXml2!.XmlAttribute) return node.value;
    return node.content;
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

type XPathNode = Parse5XPathNode | LibXmlXPathNode;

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
  private _tree: Tree<XPathNode>;
  private _node: XPathNode;
  private readonly _namespaces = new Map<string, string>();
  private readonly _variables = new Map<string, Value<XPathNode>>();

  constructor(node: ContextHost) {
    [this._tree, this._node] = XPathContext.unwrap(node);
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
      tree: this._tree,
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
    [this._tree, this._node] = XPathContext.unwrap(node);
    this._document = node.document;
  }

  private static unwrap(node: ContextHost): [Tree<XPathNode>, XPathNode] {
    const libxml = Nokogiri.LibXml2!;
    const host = node._node;
    if (host instanceof libxml.XmlTreeNode || host instanceof libxml.XmlAttribute) {
      return [LIBXML_TREE, host];
    }
    if (host instanceof libxml.XmlNode) return [LIBXML_TREE, libXmlRoot(host.doc)];
    const document = (node.document as { _node: Parse5Node })._node;
    const contextParent = (n: Parse5XPathNode) =>
      PARSE5_TREE.parent(n) ??
      (PARSE5_TREE.kind(n) === "root" || isParse5Attr(n) ? null : document);
    const tree = { ...PARSE5_TREE, root: () => document, contextParent };
    if (!(node instanceof Attr)) return [tree, host as Parse5XPathNode];
    const owner = node._parent as Parse5Element | null;
    const attr =
      owner && PARSE5_TREE.attributes(owner).find((a) => (a as Parse5AttrNode).attr === host);
    return [tree, attr ?? new Parse5AttrNode(null, host as Parse5Attr)];
  }

  private static arityError(): never {
    throw Object.assign(new SyntaxError("Invalid number of arguments"), { level: 2 });
  }

  private wrap(node: XPathNode): Node {
    if (node instanceof LibXmlRoot) return this._document as Node;
    if (node instanceof NamespaceNode) {
      return new Namespace(node, this._document) as unknown as Node;
    }
    if (node instanceof Nokogiri.LibXml2!.XmlNode) {
      return nokoXmlNodeWrap(null, libXmlPtr(node), this._document) as unknown as Node;
    }
    if (node instanceof Parse5AttrNode) {
      return new Attr(node.attr, this._document, node.owner) as unknown as Node;
    }
    if (this._tree.kind(node) === "root") return this._document as Node;
    return nokoXmlNodeWrap(null, node, this._document) as Node;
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
