import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri } from "@blazetrails/nokogiri";
import type { XmlNode } from "libxml2-wasm";
import { Document } from "../document.js";
import { Error, rxmlRaise } from "../error.js";
import { Node } from "../node.js";
import { Object } from "./object.js";

/** @noRailsEquivalent PERMANENT */
export class Context {
  readonly doc: Document;
  private _node: Node | null = null;
  private readonly _namespaces: Record<string, string> = {};

  constructor(document: Document) {
    if (!(document instanceof Document)) {
      throw new TypeError("Supplied argument must be a document or node.");
    }
    this.doc = document;
  }

  registerNamespace(prefix: string, uri: string | null): boolean {
    if (uri == null) throw new TypeError("no implicit conversion of nil into String");
    this._namespaces[String(prefix)] = uri;
    return true;
  }

  registerNamespaces(nslist: string | unknown[] | Record<string, string>): this {
    if (typeof nslist === "string") {
      const cp = nslist.indexOf(":");
      if (cp === -1) {
        this.registerNamespace(nslist, null);
      } else {
        this.registerNamespace(nslist.slice(0, cp), nslist.slice(cp + 1));
      }
    } else if (Array.isArray(nslist)) {
      for (const ns of nslist) this.registerNamespaces(ns as string);
    } else if (nslist != null && typeof nslist === "object") {
      for (const [prefix, uri] of globalThis.Object.entries(nslist)) {
        this.registerNamespace(prefix, uri);
      }
    } else {
      throw new ArgumentError(
        "Invalid argument type, only accept string, array of strings, or an array of arrays",
      );
    }
    return this;
  }

  registerNamespacesFromNode(node: Document | Node | null): this {
    let xnode;
    if (node instanceof Document) {
      xnode = node.root?._xnode ?? null;
    } else if (node instanceof Node) {
      xnode = node._xnode;
    } else {
      throw new TypeError("The first argument must be a document or node.");
    }

    let xelement = xnode;
    while (xelement != null && !(xelement instanceof Nokogiri.LibXml2!.XmlElement)) {
      xelement = xelement.parent;
    }
    if (xelement instanceof Nokogiri.LibXml2!.XmlElement) {
      for (const [prefix, uri] of globalThis.Object.entries(xelement.namespaces)) {
        if (prefix) this.registerNamespace(prefix, uri);
      }
    }
    return this;
  }

  set node(node: Node) {
    this._node = node;
  }

  find(xpathExpr: string): Object | boolean | number | string {
    const LibXml2 = Nokogiri.LibXml2!;
    const xnode = this._node?._xnode ?? this.doc.root?._xnode;
    let xobject;
    try {
      xobject = xnode == null ? [] : xnode.eval(xpathExpr, this._namespaces);
    } catch (e) {
      if (e instanceof LibXml2.XmlXPathError) rxmlRaise({ message: e.message, level: Error.ERROR });
      throw e;
    }
    return rxmlXpathToValue(this, xobject);
  }
}

/** @internal */
export function rxmlXpathToValue(
  xctxt: Context,
  xobject: XmlNode[] | boolean | number | string,
): Object | boolean | number | string {
  if (Array.isArray(xobject)) return new Object(xobject, xctxt);
  return xobject;
}
