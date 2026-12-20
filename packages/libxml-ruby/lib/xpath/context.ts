import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Document } from "../document.js";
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
    this._namespaces[String(prefix)] = uri ?? "";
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

  registerNamespacesFromNode(node: Document | Node | null): void {
    let xnode;
    if (node instanceof Document) {
      xnode = node.root?._xnode ?? null;
    } else if (node instanceof Node) {
      xnode = node._xnode;
    } else {
      throw new TypeError("The first argument must be a document or node.");
    }

    if (xnode instanceof Nokogiri.LibXml2!.XmlElement) {
      for (const [prefix, uri] of globalThis.Object.entries(xnode.namespaces)) {
        if (prefix) this.registerNamespace(prefix, uri);
      }
    }
  }

  set node(node: Node) {
    this._node = node;
  }

  find(xpathExpr: string): Object {
    const xnode = this._node?._xnode ?? this.doc.root?._xnode;
    return new Object(xnode == null ? [] : xnode.find(xpathExpr, this._namespaces), this);
  }
}
