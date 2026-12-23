import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./class-resolver.js";
import * as m1 from "./css/node.js";
import * as m2 from "./css/parser.js";
import * as m3 from "./css/selector-cache.js";
import * as m4 from "./css/syntax-error.js";
import * as m5 from "./css/tokenizer.js";
import * as m6 from "./css/xpath-visitor.js";
import * as m7 from "./gumbo.js";
import * as m8 from "./html4/element-description.js";
import * as m9 from "./html5.js";
import * as m10 from "./html5/builder.js";
import * as m11 from "./html5/document-fragment.js";
import * as m12 from "./html5/document.js";
import * as m13 from "./html5/node.js";
import * as m14 from "./syntax-error.js";
import * as m15 from "./version/info.js";
import * as m16 from "./xml.js";
import * as m17 from "./xml/attr.js";
import * as m18 from "./xml/attribute-decl.js";
import * as m19 from "./xml/builder.js";
import * as m20 from "./xml/cdata.js";
import * as m21 from "./xml/character-data.js";
import * as m22 from "./xml/document-fragment.js";
import * as m23 from "./xml/document.js";
import * as m24 from "./xml/dtd.js";
import * as m25 from "./xml/element-decl.js";
import * as m26 from "./xml/entity-decl.js";
import * as m27 from "./xml/entity-reference.js";
import * as m28 from "./xml/namespace.js";
import * as m29 from "./xml/node-set.js";
import * as m30 from "./xml/node.js";
import * as m31 from "./xml/node/save-options.js";
import * as m32 from "./xml/parse-options.js";
import * as m33 from "./xml/pp/character-data.js";
import * as m34 from "./xml/pp/node.js";
import * as m35 from "./xml/processing-instruction.js";
import * as m36 from "./xml/sax/document.js";
import * as m37 from "./xml/sax/parser-context.js";
import * as m38 from "./xml/sax/parser.js";
import * as m39 from "./xml/syntax-error.js";
import * as m40 from "./xml/text.js";
import * as m41 from "./xml/xpath-context.js";
import * as m42 from "./xml/xpath/syntax-error.js";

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
  [() => m8, "ElementDescription", "Nokogiri::HTML4::ElementDescription"],
  [() => m9, "HTML5", "Nokogiri::HTML5"],
  [() => m10, "Builder", "Nokogiri::HTML5::Builder"],
  [() => m12, "Document", "Nokogiri::HTML5::Document"],
  [() => m11, "DocumentFragment", "Nokogiri::HTML5::DocumentFragment"],
  [() => m13, "Node", "Nokogiri::HTML5::Node"],
  [() => m12, "QuirksMode", "Nokogiri::HTML5::QuirksMode"],
  [() => m14, "SyntaxError", "Nokogiri::SyntaxError"],
  [() => m15, "VersionInfo", "Nokogiri::VersionInfo"],
  [() => m16, "XML", "Nokogiri::XML"],
  [() => m17, "Attr", "Nokogiri::XML::Attr"],
  [() => m18, "AttributeDecl", "Nokogiri::XML::AttributeDecl"],
  [() => m19, "Builder", "Nokogiri::XML::Builder"],
  [() => m19, "NodeBuilder", "Nokogiri::XML::Builder::NodeBuilder"],
  [() => m20, "CDATA", "Nokogiri::XML::CDATA"],
  [() => m21, "CharacterData", "Nokogiri::XML::CharacterData"],
  [() => m23, "Document", "Nokogiri::XML::Document"],
  [() => m22, "DocumentFragment", "Nokogiri::XML::DocumentFragment"],
  [() => m24, "DTD", "Nokogiri::XML::DTD"],
  [() => m25, "ElementDecl", "Nokogiri::XML::ElementDecl"],
  [() => m26, "EntityDecl", "Nokogiri::XML::EntityDecl"],
  [() => m27, "EntityReference", "Nokogiri::XML::EntityReference"],
  [() => m28, "Namespace", "Nokogiri::XML::Namespace"],
  [() => m30, "Node", "Nokogiri::XML::Node"],
  [() => m31, "SaveOptions", "Nokogiri::XML::Node::SaveOptions"],
  [() => m29, "NodeSet", "Nokogiri::XML::NodeSet"],
  [() => m32, "ParseOptions", "Nokogiri::XML::ParseOptions"],
  [() => m33, "CharacterData", "Nokogiri::XML::PP::CharacterData"],
  [() => m34, "Node", "Nokogiri::XML::PP::Node"],
  [() => m35, "ProcessingInstruction", "Nokogiri::XML::ProcessingInstruction"],
  [() => m36, "Document", "Nokogiri::XML::SAX::Document"],
  [() => m38, "Parser", "Nokogiri::XML::SAX::Parser"],
  [() => m38, "Parser.Attribute", "Nokogiri::XML::SAX::Parser::Attribute"],
  [() => m37, "ParserContext", "Nokogiri::XML::SAX::ParserContext"],
  [() => m39, "SyntaxError", "Nokogiri::XML::SyntaxError"],
  [() => m40, "Text", "Nokogiri::XML::Text"],
  [() => m42, "SyntaxError", "Nokogiri::XML::XPath::SyntaxError"],
  [() => m41, "XPathContext", "Nokogiri::XML::XPathContext"],
]);
