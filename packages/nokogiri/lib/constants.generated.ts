import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./css/node.js";
import * as m1 from "./css/parser.js";
import * as m2 from "./css/selector-cache.js";
import * as m3 from "./css/syntax-error.js";
import * as m4 from "./css/tokenizer.js";
import * as m5 from "./css/xpath-visitor.js";
import * as m6 from "./gumbo.js";
import * as m7 from "./html5/document-fragment.js";
import * as m8 from "./html5/document.js";
import * as m9 from "./html5/node.js";
import * as m10 from "./xml/attr.js";
import * as m11 from "./xml/builder.js";
import * as m12 from "./xml/cdata.js";
import * as m13 from "./xml/character-data.js";
import * as m14 from "./xml/document-fragment.js";
import * as m15 from "./xml/document.js";
import * as m16 from "./xml/namespace.js";
import * as m17 from "./xml/node-set.js";
import * as m18 from "./xml/node.js";
import * as m19 from "./xml/node/save-options.js";
import * as m20 from "./xml/parse-options.js";
import * as m21 from "./xml/sax/document.js";
import * as m22 from "./xml/sax/parser.js";
import * as m23 from "./xml/syntax-error.js";
import * as m24 from "./xml/text.js";
import * as m25 from "./xml/xpath-context.js";
import * as m26 from "./xml/xpath/syntax-error.js";

defineConstants([
  [() => m0, "Node", "Nokogiri::CSS::Node"],
  [() => m1, "Parser", "Nokogiri::CSS::Parser"],
  [() => m2, "SelectorCache", "Nokogiri::CSS::SelectorCache"],
  [() => m3, "SyntaxError", "Nokogiri::CSS::SyntaxError"],
  [() => m4, "Tokenizer", "Nokogiri::CSS::Tokenizer"],
  [() => m4, "ScanError", "Nokogiri::CSS::Tokenizer::ScanError"],
  [() => m5, "XPathVisitor", "Nokogiri::CSS::XPathVisitor"],
  [() => m5, "BuiltinsConfig", "Nokogiri::CSS::XPathVisitor::BuiltinsConfig"],
  [() => m5, "DoctypeConfig", "Nokogiri::CSS::XPathVisitor::DoctypeConfig"],
  [() => m6, "Gumbo", "Nokogiri::Gumbo"],
  [() => m8, "Document", "Nokogiri::HTML5::Document"],
  [() => m7, "DocumentFragment", "Nokogiri::HTML5::DocumentFragment"],
  [() => m9, "Node", "Nokogiri::HTML5::Node"],
  [() => m8, "QuirksMode", "Nokogiri::HTML5::QuirksMode"],
  [() => m10, "Attr", "Nokogiri::XML::Attr"],
  [() => m11, "Builder", "Nokogiri::XML::Builder"],
  [() => m11, "NodeBuilder", "Nokogiri::XML::Builder::NodeBuilder"],
  [() => m12, "CDATA", "Nokogiri::XML::CDATA"],
  [() => m13, "CharacterData", "Nokogiri::XML::CharacterData"],
  [() => m15, "XmlDocument", "Nokogiri::XML::Document"],
  [() => m14, "DocumentFragment", "Nokogiri::XML::DocumentFragment"],
  [() => m16, "Namespace", "Nokogiri::XML::Namespace"],
  [() => m18, "XmlNode", "Nokogiri::XML::Node"],
  [() => m19, "SaveOptions", "Nokogiri::XML::Node::SaveOptions"],
  [() => m17, "NodeSet", "Nokogiri::XML::NodeSet"],
  [() => m20, "ParseOptions", "Nokogiri::XML::ParseOptions"],
  [() => m21, "SaxDocument", "Nokogiri::XML::SAX::Document"],
  [() => m22, "SaxParser", "Nokogiri::XML::SAX::Parser"],
  [() => m23, "SyntaxError", "Nokogiri::XML::SyntaxError"],
  [() => m24, "Text", "Nokogiri::XML::Text"],
  [() => m26, "SyntaxError", "Nokogiri::XML::XPath::SyntaxError"],
  [() => m25, "XPathContext", "Nokogiri::XML::XPathContext"],
]);
