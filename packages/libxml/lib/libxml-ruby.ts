import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Attr } from "./attr.js";
import { Attributes } from "./attributes.js";
import { Document } from "./document.js";
import { Error } from "./error.js";
import { Node, libxml2Globals } from "./node.js";
import { Parser } from "./parser.js";
import { SaxParser } from "./sax-parser.js";
import { Context } from "./xpath/context.js";
import { Object as XPathObject } from "./xpath/object.js";

export const XML = {
  Attr,
  Attributes,
  Document,
  Error,
  Node,
  Parser,
  SaxParser,
  XPath: { Context, Object: XPathObject },
  get defaultSaveNoEmptyTags(): boolean {
    if (libxml2Globals.xmlSaveNoEmptyTags) return true;
    else return false;
  },
  set defaultSaveNoEmptyTags(value: unknown) {
    if (value === false) {
      libxml2Globals.xmlSaveNoEmptyTags = false;
    } else if (value === true) {
      libxml2Globals.xmlSaveNoEmptyTags = true;
    } else {
      throw new ArgumentError("Invalid argument, must be a boolean");
    }
  },
};

export const LibXML = { XML };
constSet(TopLevel, "LibXML", LibXML);

import "./constants.generated.js";

export { Attr, Attributes, Document, Error, Node, Parser, SaxParser };
export type { SaxCallbacks } from "./sax-callbacks.js";
export type { IO } from "./parser/context.js";
