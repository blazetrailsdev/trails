import type { Builder as Html4Builder } from "./html4/builder.js";
import type { Document as Html4Document } from "./html4/document.js";
import type { DocumentFragment as Html4DocumentFragment } from "./html4/document-fragment.js";
import type { ElementDescription as Html4ElementDescription } from "./html4/element-description.js";
import type { EncodingReader as Html4EncodingReader } from "./html4/encoding-reader.js";
import type { Parser as SaxParser } from "./html4/sax/parser.js";
import type { ParserContext as SaxParserContext } from "./html4/sax/parser-context.js";
import type { PushParser as SaxPushParser } from "./html4/sax/push-parser.js";

function HTML4(...args: Parameters<typeof Html4Document.parse>): Html4Document {
  return HTML4.Document.parse(...args);
}

export function parse(...args: Parameters<typeof Html4Document.parse>): Html4Document {
  return HTML4.Document.parse(...args);
}

export function fragment(
  ...args: Parameters<typeof Html4DocumentFragment.parse>
): Html4DocumentFragment {
  return HTML4.DocumentFragment.parse(...args);
}

declare namespace HTML4 {
  let Builder: typeof Html4Builder;
  let Document: typeof Html4Document;
  let DocumentFragment: typeof Html4DocumentFragment;
  let ElementDescription: typeof Html4ElementDescription;
  let EncodingReader: typeof Html4EncodingReader;
  let SAX: {
    name: string;
    Parser: typeof SaxParser;
    ParserContext: typeof SaxParserContext;
    PushParser: typeof SaxPushParser;
  };
}

export { HTML4 };

Object.defineProperty(HTML4, "name", { value: "Nokogiri::HTML4" });
HTML4.parse = parse;
HTML4.fragment = fragment;
