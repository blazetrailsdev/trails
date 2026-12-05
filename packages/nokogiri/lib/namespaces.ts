import { TopLevel, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { forceEncoding, rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

import { XML } from "./xml.js";
import type { Node } from "./html5/node.js";
import type { Document as Html5Document } from "./html5/document.js";
import type { DocumentFragment as Html5DocumentFragment } from "./html5/document-fragment.js";
import type { Builder as Html5Builder } from "./html5/builder.js";
import type { Node as CssNode } from "./css/node.js";
import type { Parser as CssParser } from "./css/parser.js";
import type { SelectorCache } from "./css/selector-cache.js";
import type { SyntaxError as CssSyntaxError } from "./css/syntax-error.js";
import type { XPathVisitor } from "./css/xpath-visitor.js";
import type { Tokenizer } from "./css/tokenizer.js";
import type { parse, xpathFor } from "./css.js";
import type { ClassResolver } from "./class-resolver.js";
import type { VersionInfo } from "./version/info.js";

export { XML };

export const HTML5 = {
  name: "Nokogiri::HTML5",
  parse(...args: Parameters<typeof Html5Document.parse>): Html5Document {
    return HTML5.Document.parse(...args);
  },
  fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment {
    return HTML5.DocumentFragment.parse(...args);
  },
} as {
  name: string;
  parse(...args: Parameters<typeof Html5Document.parse>): Html5Document;
  fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment;
  Node: typeof Node;
  Builder: typeof Html5Builder;
  DocumentFragment: typeof Html5DocumentFragment;
  Document: typeof Html5Document;
  QuirksMode: { NO_QUIRKS: number; QUIRKS: number; LIMITED_QUIRKS: number };
  readAndEncode(string: unknown, encoding: string | null): string;
};

HTML5.readAndEncode = function readAndEncode(string: unknown, encoding: string | null): string {
  let str: string | Uint8Array;
  if (rbObjRespondTo(string, "read")) {
    const io = string as { read(options?: { encoding: string }): string | Uint8Array };
    str = encoding == null ? io.read() : io.read({ encoding });
  } else {
    str = rbObjAsString(string);
    /** @inventedArm instanceof — PERMANENT */
    if (encoding != null && string instanceof Uint8Array) {
      str = string.slice();
      str = forceEncoding(str, encoding);
    }
  }

  if (rbObjEncoding(str) !== Encoding.UTF_8) {
    str = reencode(str);
  }
  /** @inventedArm instanceof — PERMANENT */
  if (str instanceof Uint8Array) {
    str = encode(str, Encoding.UTF_8, { invalid: ":replace" });
  }
  return str as string;
};

/** @internal */
function reencode(body: string | Uint8Array, contentType: string | null = null): string {
  if (rbObjEncoding(body) === Encoding.ASCII_8BIT) {
    const bytes = body as Uint8Array;
    let encoding: string | Encoding | null = null;

    const initialBytes = Array.from(bytes.subarray(0, 3));
    if (initialBytes[0] === 0xef && initialBytes[1] === 0xbb && initialBytes[2] === 0xbf) {
      encoding = Encoding.UTF_8;
    } else if (initialBytes[0] === 0xfe && initialBytes[1] === 0xff) {
      encoding = "UTF-16BE";
    } else if (initialBytes[0] === 0xff && initialBytes[1] === 0xfe) {
      encoding = "UTF-16LE";
    }

    if (contentType) {
      encoding ??= /charset=["']?(.*?)($|["';\s])/im.exec(contentType)?.[1] ?? null;
    }

    if (encoding == null) {
      const data = String.fromCharCode(...bytes.subarray(0, 1024)).replace(
        /<!--.*?(-->|(?=\n?$))/gs,
        "",
      );
      for (const meta of data.match(/<meta.*?>/gis) ?? []) {
        encoding ??= /charset=["']?([^>]*?)($|["'\s>])/ims.exec(meta)?.[1] ?? null;
      }
    }

    encoding ??= "ISO-8859-1";

    body = bytes.slice();
    try {
      body = forceEncoding(body, encoding);
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      body = forceEncoding(body, "ISO-8859-1");
    }
  }

  return encode(body, Encoding.UTF_8) as string;
}

export const XPath = { name: "Nokogiri::XML::XPath" } as typeof XML.XPath;
constSet(XML, "XPath", XPath);

export const SAX = { name: "Nokogiri::XML::SAX" } as typeof XML.SAX;
constSet(XML, "SAX", SAX);

export const CSS = { name: "Nokogiri::CSS" } as {
  name: string;
  Node: typeof CssNode;
  Parser: typeof CssParser;
  SelectorCache: typeof SelectorCache;
  SyntaxError: typeof CssSyntaxError;
  XPathVisitor: typeof XPathVisitor;
  Tokenizer: typeof Tokenizer;
  parse: typeof parse;
  xpathFor: typeof xpathFor;
};

export type LibXml2 = typeof import("libxml2-wasm") & {
  XmlDocument: { getInstance(ptr: number): import("libxml2-wasm").XmlDocument };
} & Pick<
    typeof import("libxml2-wasm/lib/libxml2.mjs"),
    | "allocCStringArray"
    | "free"
    | "xmlC14NExecute"
    | "xmlOutputBufferClose"
    | "xmlAddChild"
    | "xmlAddNextSibling"
    | "xmlAddPrevSibling"
    | "xmlUnlinkNode"
    | "xmlNewParserCtxt"
    | "xmlCtxtSetErrorHandler"
    | "xmlReadString"
    | "xmlFreeDtd"
    | "xmlFreeNode"
    | "xmlFreeParserCtxt"
    | "xmlGetIntSubset"
    | "error"
    | "XmlTreeCommonStruct"
    | "xmlSaveToIO"
    | "xmlSaveSetIndentString"
    | "xmlSaveTree"
    | "xmlSaveClose"
    | "xmlDocGetRootElement"
    | "xmlDocSetRootElement"
    | "xmlGetNodePath"
    | "xmlHasNsProp"
    | "xmlReadMemory"
    | "xmlNewCDataBlock"
    | "xmlNewDocComment"
    | "xmlNewDocNode"
    | "xmlNewDocText"
    | "xmlNewNs"
    | "XmlNodeStruct"
    | "xmlNodeSetContent"
    | "XmlNsStruct"
    | "xmlSearchNs"
    | "xmlSetNs"
  > & {
    xmlNewDoc(version: string): number;
    XmlAttributeStruct: { defaultValue(ptr: number): string | null };
    XmlDtdStruct: {
      ExternalID(ptr: number): string | null;
      SystemID(ptr: number): string | null;
    };
    addFunction(func: (...args: number[]) => number, sig: string): number;
    xmlOutputBufferCreateIO(handler: import("libxml2-wasm").XmlOutputBufferHandler): number;
    createNode(nodePtr: number): import("libxml2-wasm").XmlNode;
  };

const loadPath: Record<string, () => Promise<unknown>> = {
  "nokogiri/extension": () => import("./extension.js"),
};

export const Nokogiri = { name: "Nokogiri", loadPath, XML, HTML5, CSS } as {
  name: string;
  loadPath: Record<string, () => Promise<unknown>>;
  /** @noRailsEquivalent PERMANENT */
  LibXml2?: LibXml2;
  XML: typeof XML;
  HTML5: typeof HTML5;
  CSS: typeof CSS;
  ClassResolver: typeof ClassResolver;
  VersionInfo: typeof VersionInfo;
  VERSION: string;
  VERSION_INFO?: ReturnType<VersionInfo["toHash"]>;
  LIBXML_MEMORY_MANAGEMENT?: string;
  LIBXSLT_PATCHES?: string[] | null;
  OTHER_LIBRARY_VERSIONS?: string;
  JAR_DEPENDENCIES?: Record<string, string>;
  LIBXML_COMPILED_VERSION?: string;
  LIBXML_LOADED_VERSION?: string;
  LIBXSLT_COMPILED_VERSION?: string;
  LIBXSLT_LOADED_VERSION?: string;
  PACKAGED_LIBRARIES?: boolean;
  PRECOMPILED_LIBRARIES?: boolean;
  LIBXML2_PATCHES?: string[];
  LIBXML_ICONV_ENABLED?: boolean;
  LIBXML_ZLIB_ENABLED?: boolean;
  LIBXML_HTTP_ENABLED?: boolean;
  LIBXSLT_DATETIME_ENABLED?: boolean;
};
constSet(TopLevel, "Nokogiri", Nokogiri);
