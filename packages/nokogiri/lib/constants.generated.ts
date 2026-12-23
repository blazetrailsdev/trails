import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./class-resolver.js";
import * as m1 from "./css/node.js";
import * as m2 from "./css/parser.js";
import * as m3 from "./css/selector-cache.js";
import * as m4 from "./css/syntax-error.js";
import * as m5 from "./css/tokenizer.js";
import * as m6 from "./css/xpath-visitor.js";
import * as m7 from "./gumbo.js";
import * as m8 from "./html4.js";
import * as m9 from "./html4/document-fragment.js";
import * as m10 from "./html4/document.js";
import * as m11 from "./html4/element-description.js";
import * as m12 from "./html4/encoding-reader.js";
import * as m13 from "./html4/sax/parser.js";
import * as m14 from "./html4/sax/push-parser.js";
import * as m15 from "./html5.js";
import * as m16 from "./html5/builder.js";
import * as m17 from "./html5/document-fragment.js";
import * as m18 from "./html5/document.js";
import * as m19 from "./html5/node.js";
import * as m20 from "./syntax-error.js";
import * as m21 from "./version/info.js";
import * as m22 from "./xml.js";
import * as m23 from "./xml/attr.js";
import * as m24 from "./xml/attribute-decl.js";
import * as m25 from "./xml/builder.js";
import * as m26 from "./xml/cdata.js";
import * as m27 from "./xml/character-data.js";
import * as m28 from "./xml/document-fragment.js";
import * as m29 from "./xml/document.js";
import * as m30 from "./xml/dtd.js";
import * as m31 from "./xml/element-decl.js";
import * as m32 from "./xml/entity-decl.js";
import * as m33 from "./xml/entity-reference.js";
import * as m34 from "./xml/namespace.js";
import * as m35 from "./xml/node-set.js";
import * as m36 from "./xml/node.js";
import * as m37 from "./xml/node/save-options.js";
import * as m38 from "./xml/parse-options.js";
import * as m39 from "./xml/pp/character-data.js";
import * as m40 from "./xml/pp/node.js";
import * as m41 from "./xml/processing-instruction.js";
import * as m42 from "./xml/sax/document.js";
import * as m43 from "./xml/sax/parser-context.js";
import * as m44 from "./xml/sax/parser.js";
import * as m45 from "./xml/syntax-error.js";
import * as m46 from "./xml/text.js";
import * as m47 from "./xml/xpath-context.js";
import * as m48 from "./xml/xpath/syntax-error.js";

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
  [() => m8, "HTML4", "Nokogiri::HTML4"],
  [() => m10, "Document", "Nokogiri::HTML4::Document"],
  [() => m9, "DocumentFragment", "Nokogiri::HTML4::DocumentFragment"],
  [() => m11, "ElementDescription", "Nokogiri::HTML4::ElementDescription"],
  [() => m12, "EncodingReader", "Nokogiri::HTML4::EncodingReader"],
  [() => m12, "EncodingReader.EncodingFound", "Nokogiri::HTML4::EncodingReader::EncodingFound"],
  [() => m12, "EncodingReader.SAXHandler", "Nokogiri::HTML4::EncodingReader::SAXHandler"],
  [() => m13, "Parser", "Nokogiri::HTML4::SAX::Parser"],
  [() => m14, "PushParser", "Nokogiri::HTML4::SAX::PushParser"],
  [() => m15, "HTML5", "Nokogiri::HTML5"],
  [() => m16, "Builder", "Nokogiri::HTML5::Builder"],
  [() => m18, "Document", "Nokogiri::HTML5::Document"],
  [() => m17, "DocumentFragment", "Nokogiri::HTML5::DocumentFragment"],
  [() => m19, "Node", "Nokogiri::HTML5::Node"],
  [() => m18, "QuirksMode", "Nokogiri::HTML5::QuirksMode"],
  [() => m20, "SyntaxError", "Nokogiri::SyntaxError"],
  [() => m21, "VersionInfo", "Nokogiri::VersionInfo"],
  [() => m22, "XML", "Nokogiri::XML"],
  [() => m23, "Attr", "Nokogiri::XML::Attr"],
  [() => m24, "AttributeDecl", "Nokogiri::XML::AttributeDecl"],
  [() => m25, "Builder", "Nokogiri::XML::Builder"],
  [() => m25, "NodeBuilder", "Nokogiri::XML::Builder::NodeBuilder"],
  [() => m26, "CDATA", "Nokogiri::XML::CDATA"],
  [() => m27, "CharacterData", "Nokogiri::XML::CharacterData"],
  [() => m29, "Document", "Nokogiri::XML::Document"],
  [() => m28, "DocumentFragment", "Nokogiri::XML::DocumentFragment"],
  [() => m30, "DTD", "Nokogiri::XML::DTD"],
  [() => m31, "ElementDecl", "Nokogiri::XML::ElementDecl"],
  [() => m32, "EntityDecl", "Nokogiri::XML::EntityDecl"],
  [() => m33, "EntityReference", "Nokogiri::XML::EntityReference"],
  [() => m34, "Namespace", "Nokogiri::XML::Namespace"],
  [() => m36, "Node", "Nokogiri::XML::Node"],
  [() => m37, "SaveOptions", "Nokogiri::XML::Node::SaveOptions"],
  [() => m35, "NodeSet", "Nokogiri::XML::NodeSet"],
  [() => m38, "ParseOptions", "Nokogiri::XML::ParseOptions"],
  [() => m39, "CharacterData", "Nokogiri::XML::PP::CharacterData"],
  [() => m40, "Node", "Nokogiri::XML::PP::Node"],
  [() => m41, "ProcessingInstruction", "Nokogiri::XML::ProcessingInstruction"],
  [() => m42, "Document", "Nokogiri::XML::SAX::Document"],
  [() => m44, "Parser", "Nokogiri::XML::SAX::Parser"],
  [() => m44, "Parser.Attribute", "Nokogiri::XML::SAX::Parser::Attribute"],
  [() => m43, "ParserContext", "Nokogiri::XML::SAX::ParserContext"],
  [() => m45, "SyntaxError", "Nokogiri::XML::SyntaxError"],
  [() => m46, "Text", "Nokogiri::XML::Text"],
  [() => m48, "SyntaxError", "Nokogiri::XML::XPath::SyntaxError"],
  [() => m47, "XPathContext", "Nokogiri::XML::XPathContext"],
]);
