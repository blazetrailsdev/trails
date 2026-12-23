import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./class-resolver.js";
import * as m1 from "./css/node.js";
import * as m2 from "./css/parser.js";
import * as m3 from "./css/selector-cache.js";
import * as m4 from "./css/syntax-error.js";
import * as m5 from "./css/tokenizer.js";
import * as m6 from "./css/xpath-visitor.js";
import * as m7 from "./gumbo.js";
import * as m8 from "./html4/document.js";
import * as m9 from "./html4/element-description.js";
import * as m10 from "./html5.js";
import * as m11 from "./html5/builder.js";
import * as m12 from "./html5/document-fragment.js";
import * as m13 from "./html5/document.js";
import * as m14 from "./html5/node.js";
import * as m15 from "./syntax-error.js";
import * as m16 from "./version/info.js";
import * as m17 from "./xml.js";
import * as m18 from "./xml/attr.js";
import * as m19 from "./xml/attribute-decl.js";
import * as m20 from "./xml/builder.js";
import * as m21 from "./xml/cdata.js";
import * as m22 from "./xml/character-data.js";
import * as m23 from "./xml/document-fragment.js";
import * as m24 from "./xml/document.js";
import * as m25 from "./xml/dtd.js";
import * as m26 from "./xml/element-decl.js";
import * as m27 from "./xml/entity-decl.js";
import * as m28 from "./xml/entity-reference.js";
import * as m29 from "./xml/namespace.js";
import * as m30 from "./xml/node-set.js";
import * as m31 from "./xml/node.js";
import * as m32 from "./xml/node/save-options.js";
import * as m33 from "./xml/parse-options.js";
import * as m34 from "./xml/pp/character-data.js";
import * as m35 from "./xml/pp/node.js";
import * as m36 from "./xml/processing-instruction.js";
import * as m37 from "./xml/sax/document.js";
import * as m38 from "./xml/sax/parser-context.js";
import * as m39 from "./xml/sax/parser.js";
import * as m40 from "./xml/syntax-error.js";
import * as m41 from "./xml/text.js";
import * as m42 from "./xml/xpath-context.js";
import * as m43 from "./xml/xpath/syntax-error.js";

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
  [() => m8, "Document", "Nokogiri::HTML4::Document"],
  [() => m9, "ElementDescription", "Nokogiri::HTML4::ElementDescription"],
  [() => m10, "HTML5", "Nokogiri::HTML5"],
  [() => m11, "Builder", "Nokogiri::HTML5::Builder"],
  [() => m13, "Document", "Nokogiri::HTML5::Document"],
  [() => m12, "DocumentFragment", "Nokogiri::HTML5::DocumentFragment"],
  [() => m14, "Node", "Nokogiri::HTML5::Node"],
  [() => m13, "QuirksMode", "Nokogiri::HTML5::QuirksMode"],
  [() => m15, "SyntaxError", "Nokogiri::SyntaxError"],
  [() => m16, "VersionInfo", "Nokogiri::VersionInfo"],
  [() => m17, "XML", "Nokogiri::XML"],
  [() => m18, "Attr", "Nokogiri::XML::Attr"],
  [() => m19, "AttributeDecl", "Nokogiri::XML::AttributeDecl"],
  [() => m20, "Builder", "Nokogiri::XML::Builder"],
  [() => m20, "NodeBuilder", "Nokogiri::XML::Builder::NodeBuilder"],
  [() => m21, "CDATA", "Nokogiri::XML::CDATA"],
  [() => m22, "CharacterData", "Nokogiri::XML::CharacterData"],
  [() => m24, "Document", "Nokogiri::XML::Document"],
  [() => m23, "DocumentFragment", "Nokogiri::XML::DocumentFragment"],
  [() => m25, "DTD", "Nokogiri::XML::DTD"],
  [() => m26, "ElementDecl", "Nokogiri::XML::ElementDecl"],
  [() => m27, "EntityDecl", "Nokogiri::XML::EntityDecl"],
  [() => m28, "EntityReference", "Nokogiri::XML::EntityReference"],
  [() => m29, "Namespace", "Nokogiri::XML::Namespace"],
  [() => m31, "Node", "Nokogiri::XML::Node"],
  [() => m32, "SaveOptions", "Nokogiri::XML::Node::SaveOptions"],
  [() => m30, "NodeSet", "Nokogiri::XML::NodeSet"],
  [() => m33, "ParseOptions", "Nokogiri::XML::ParseOptions"],
  [() => m34, "CharacterData", "Nokogiri::XML::PP::CharacterData"],
  [() => m35, "Node", "Nokogiri::XML::PP::Node"],
  [() => m36, "ProcessingInstruction", "Nokogiri::XML::ProcessingInstruction"],
  [() => m37, "Document", "Nokogiri::XML::SAX::Document"],
  [() => m39, "Parser", "Nokogiri::XML::SAX::Parser"],
  [() => m39, "Parser.Attribute", "Nokogiri::XML::SAX::Parser::Attribute"],
  [() => m38, "ParserContext", "Nokogiri::XML::SAX::ParserContext"],
  [() => m40, "SyntaxError", "Nokogiri::XML::SyntaxError"],
  [() => m41, "Text", "Nokogiri::XML::Text"],
  [() => m43, "SyntaxError", "Nokogiri::XML::XPath::SyntaxError"],
  [() => m42, "XPathContext", "Nokogiri::XML::XPathContext"],
]);
