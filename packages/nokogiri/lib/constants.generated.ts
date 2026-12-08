import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./class-resolver.js";
import * as m1 from "./css/node.js";
import * as m2 from "./css/parser.js";
import * as m3 from "./css/selector-cache.js";
import * as m4 from "./css/syntax-error.js";
import * as m5 from "./css/tokenizer.js";
import * as m6 from "./css/xpath-visitor.js";
import * as m7 from "./gumbo.js";
import * as m8 from "./html5.js";
import * as m9 from "./html5/builder.js";
import * as m10 from "./html5/document-fragment.js";
import * as m11 from "./html5/document.js";
import * as m12 from "./html5/node.js";
import * as m13 from "./syntax-error.js";
import * as m14 from "./version/info.js";
import * as m15 from "./xml.js";
import * as m16 from "./xml/attr.js";
import * as m17 from "./xml/attribute-decl.js";
import * as m18 from "./xml/builder.js";
import * as m19 from "./xml/cdata.js";
import * as m20 from "./xml/character-data.js";
import * as m21 from "./xml/document-fragment.js";
import * as m22 from "./xml/document.js";
import * as m23 from "./xml/dtd.js";
import * as m24 from "./xml/element-decl.js";
import * as m25 from "./xml/entity-decl.js";
import * as m26 from "./xml/entity-reference.js";
import * as m27 from "./xml/namespace.js";
import * as m28 from "./xml/node-set.js";
import * as m29 from "./xml/node.js";
import * as m30 from "./xml/node/save-options.js";
import * as m31 from "./xml/parse-options.js";
import * as m32 from "./xml/pp/character-data.js";
import * as m33 from "./xml/pp/node.js";
import * as m34 from "./xml/processing-instruction.js";
import * as m35 from "./xml/sax/document.js";
import * as m36 from "./xml/sax/parser.js";
import * as m37 from "./xml/syntax-error.js";
import * as m38 from "./xml/text.js";
import * as m39 from "./xml/xpath-context.js";
import * as m40 from "./xml/xpath/syntax-error.js";

defineConstants([
  [() => m0, "ClassResolver", "Nokogiri::ClassResolver"],
  [() => m1, "Node", "Nokogiri::CSS::Node"],
  [() => m2, "Parser", "Nokogiri::CSS::Parser"],
  [() => m3, "SelectorCache", "Nokogiri::CSS::SelectorCache"],
  [() => m4, "SyntaxError", "Nokogiri::CSS::SyntaxError"],
  [() => m5, "Tokenizer", "Nokogiri::CSS::Tokenizer"],
  [() => m5, "ScanError", "Nokogiri::CSS::Tokenizer::ScanError"],
  [() => m6, "XPathVisitor", "Nokogiri::CSS::XPathVisitor"],
  [() => m6, "BuiltinsConfig", "Nokogiri::CSS::XPathVisitor::BuiltinsConfig"],
  [() => m6, "DoctypeConfig", "Nokogiri::CSS::XPathVisitor::DoctypeConfig"],
  [() => m7, "Gumbo", "Nokogiri::Gumbo"],
  [() => m8, "HTML5", "Nokogiri::HTML5"],
  [() => m9, "Builder", "Nokogiri::HTML5::Builder"],
  [() => m11, "Document", "Nokogiri::HTML5::Document"],
  [() => m10, "DocumentFragment", "Nokogiri::HTML5::DocumentFragment"],
  [() => m12, "Node", "Nokogiri::HTML5::Node"],
  [() => m11, "QuirksMode", "Nokogiri::HTML5::QuirksMode"],
  [() => m13, "SyntaxError", "Nokogiri::SyntaxError"],
  [() => m14, "VersionInfo", "Nokogiri::VersionInfo"],
  [() => m15, "XML", "Nokogiri::XML"],
  [() => m16, "Attr", "Nokogiri::XML::Attr"],
  [() => m17, "AttributeDecl", "Nokogiri::XML::AttributeDecl"],
  [() => m18, "Builder", "Nokogiri::XML::Builder"],
  [() => m18, "NodeBuilder", "Nokogiri::XML::Builder::NodeBuilder"],
  [() => m19, "CDATA", "Nokogiri::XML::CDATA"],
  [() => m20, "CharacterData", "Nokogiri::XML::CharacterData"],
  [() => m22, "Document", "Nokogiri::XML::Document"],
  [() => m21, "DocumentFragment", "Nokogiri::XML::DocumentFragment"],
  [() => m23, "DTD", "Nokogiri::XML::DTD"],
  [() => m24, "ElementDecl", "Nokogiri::XML::ElementDecl"],
  [() => m25, "EntityDecl", "Nokogiri::XML::EntityDecl"],
  [() => m26, "EntityReference", "Nokogiri::XML::EntityReference"],
  [() => m27, "Namespace", "Nokogiri::XML::Namespace"],
  [() => m29, "Node", "Nokogiri::XML::Node"],
  [() => m30, "SaveOptions", "Nokogiri::XML::Node::SaveOptions"],
  [() => m28, "NodeSet", "Nokogiri::XML::NodeSet"],
  [() => m31, "ParseOptions", "Nokogiri::XML::ParseOptions"],
  [() => m32, "CharacterData", "Nokogiri::XML::PP::CharacterData"],
  [() => m33, "Node", "Nokogiri::XML::PP::Node"],
  [() => m34, "ProcessingInstruction", "Nokogiri::XML::ProcessingInstruction"],
  [() => m35, "Document", "Nokogiri::XML::SAX::Document"],
  [() => m36, "Parser", "Nokogiri::XML::SAX::Parser"],
  [() => m37, "SyntaxError", "Nokogiri::XML::SyntaxError"],
  [() => m38, "Text", "Nokogiri::XML::Text"],
  [() => m40, "SyntaxError", "Nokogiri::XML::XPath::SyntaxError"],
  [() => m39, "XPathContext", "Nokogiri::XML::XPathContext"],
]);
