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
import * as m9 from "./html4/builder.js";
import * as m10 from "./html4/document-fragment.js";
import * as m11 from "./html4/document.js";
import * as m12 from "./html4/element-description.js";
import * as m13 from "./html4/encoding-reader.js";
import * as m14 from "./html4/sax/parser-context.js";
import * as m15 from "./html4/sax/parser.js";
import * as m16 from "./html4/sax/push-parser.js";
import * as m17 from "./html5.js";
import * as m18 from "./html5/builder.js";
import * as m19 from "./html5/document-fragment.js";
import * as m20 from "./html5/document.js";
import * as m21 from "./html5/node.js";
import * as m22 from "./syntax-error.js";
import * as m23 from "./version/info.js";
import * as m24 from "./xml.js";
import * as m25 from "./xml/attr.js";
import * as m26 from "./xml/attribute-decl.js";
import * as m27 from "./xml/builder.js";
import * as m28 from "./xml/cdata.js";
import * as m29 from "./xml/character-data.js";
import * as m30 from "./xml/document-fragment.js";
import * as m31 from "./xml/document.js";
import * as m32 from "./xml/dtd.js";
import * as m33 from "./xml/element-decl.js";
import * as m34 from "./xml/entity-decl.js";
import * as m35 from "./xml/entity-reference.js";
import * as m36 from "./xml/namespace.js";
import * as m37 from "./xml/node-set.js";
import * as m38 from "./xml/node.js";
import * as m39 from "./xml/node/save-options.js";
import * as m40 from "./xml/parse-options.js";
import * as m41 from "./xml/pp/character-data.js";
import * as m42 from "./xml/pp/node.js";
import * as m43 from "./xml/processing-instruction.js";
import * as m44 from "./xml/sax/document.js";
import * as m45 from "./xml/sax/parser-context.js";
import * as m46 from "./xml/sax/parser.js";
import * as m47 from "./xml/sax/push-parser.js";
import * as m48 from "./xml/schema.js";
import * as m49 from "./xml/syntax-error.js";
import * as m50 from "./xml/text.js";
import * as m51 from "./xml/xpath-context.js";
import * as m52 from "./xml/xpath/syntax-error.js";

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
  [() => m9, "Builder", "Nokogiri::HTML4::Builder"],
  [() => m11, "Document", "Nokogiri::HTML4::Document"],
  [() => m10, "DocumentFragment", "Nokogiri::HTML4::DocumentFragment"],
  [() => m12, "ElementDescription", "Nokogiri::HTML4::ElementDescription"],
  [() => m13, "EncodingReader", "Nokogiri::HTML4::EncodingReader"],
  [() => m13, "EncodingReader.EncodingFound", "Nokogiri::HTML4::EncodingReader::EncodingFound"],
  [() => m13, "EncodingReader.SAXHandler", "Nokogiri::HTML4::EncodingReader::SAXHandler"],
  [() => m15, "Parser", "Nokogiri::HTML4::SAX::Parser"],
  [() => m14, "ParserContext", "Nokogiri::HTML4::SAX::ParserContext"],
  [() => m16, "PushParser", "Nokogiri::HTML4::SAX::PushParser"],
  [() => m17, "HTML5", "Nokogiri::HTML5"],
  [() => m18, "Builder", "Nokogiri::HTML5::Builder"],
  [() => m20, "Document", "Nokogiri::HTML5::Document"],
  [() => m19, "DocumentFragment", "Nokogiri::HTML5::DocumentFragment"],
  [() => m21, "Node", "Nokogiri::HTML5::Node"],
  [() => m20, "QuirksMode", "Nokogiri::HTML5::QuirksMode"],
  [() => m22, "SyntaxError", "Nokogiri::SyntaxError"],
  [() => m23, "VersionInfo", "Nokogiri::VersionInfo"],
  [() => m24, "XML", "Nokogiri::XML"],
  [() => m25, "Attr", "Nokogiri::XML::Attr"],
  [() => m26, "AttributeDecl", "Nokogiri::XML::AttributeDecl"],
  [() => m27, "Builder", "Nokogiri::XML::Builder"],
  [() => m27, "NodeBuilder", "Nokogiri::XML::Builder::NodeBuilder"],
  [() => m28, "CDATA", "Nokogiri::XML::CDATA"],
  [() => m29, "CharacterData", "Nokogiri::XML::CharacterData"],
  [() => m31, "Document", "Nokogiri::XML::Document"],
  [() => m30, "DocumentFragment", "Nokogiri::XML::DocumentFragment"],
  [() => m32, "DTD", "Nokogiri::XML::DTD"],
  [() => m33, "ElementDecl", "Nokogiri::XML::ElementDecl"],
  [() => m34, "EntityDecl", "Nokogiri::XML::EntityDecl"],
  [() => m35, "EntityReference", "Nokogiri::XML::EntityReference"],
  [() => m36, "Namespace", "Nokogiri::XML::Namespace"],
  [() => m38, "Node", "Nokogiri::XML::Node"],
  [() => m39, "SaveOptions", "Nokogiri::XML::Node::SaveOptions"],
  [() => m37, "NodeSet", "Nokogiri::XML::NodeSet"],
  [() => m40, "ParseOptions", "Nokogiri::XML::ParseOptions"],
  [() => m41, "CharacterData", "Nokogiri::XML::PP::CharacterData"],
  [() => m42, "Node", "Nokogiri::XML::PP::Node"],
  [() => m43, "ProcessingInstruction", "Nokogiri::XML::ProcessingInstruction"],
  [() => m44, "Document", "Nokogiri::XML::SAX::Document"],
  [() => m46, "Parser", "Nokogiri::XML::SAX::Parser"],
  [() => m46, "Parser.Attribute", "Nokogiri::XML::SAX::Parser::Attribute"],
  [() => m45, "ParserContext", "Nokogiri::XML::SAX::ParserContext"],
  [() => m47, "PushParser", "Nokogiri::XML::SAX::PushParser"],
  [() => m48, "Schema", "Nokogiri::XML::Schema"],
  [() => m49, "SyntaxError", "Nokogiri::XML::SyntaxError"],
  [() => m50, "Text", "Nokogiri::XML::Text"],
  [() => m52, "SyntaxError", "Nokogiri::XML::XPath::SyntaxError"],
  [() => m51, "XPathContext", "Nokogiri::XML::XPathContext"],
]);
