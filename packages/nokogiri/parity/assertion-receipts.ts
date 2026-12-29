import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const malformedHtmlFragment = (pattern: number, below214: number): AssertionReceipt[] => [
  {
    kind: "assert_pattern",
    value: null,
    as: "assert_match",
    reason: `xml/test_node.rb:${pattern} \`assert_pattern { x => pattern }\` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with \`toMatchObject\``,
  },
  ...["n:1", "n:1", "s:<div></div>"].map((value, i) => ({
    kind: "assert_equal",
    value,
    as: null,
    reason: `xml/test_node.rb:${below214 + i} is the libxml2 < 2.14.0 arm; trails' libxml2-wasm is >= 2.14.0`,
  })),
];

export const nokogiri: Record<string, AssertionReceipt[]> = {
  "nokogiri:html4/sax/test_parser.rb › TestCase › Nokogiri::HTML4::SAX::Parser › encoding › overrides the UTF-8 document's encoding when set via initializer":
    [
      {
        kind: "assert_includes",
        value: "s:error_func: %s",
        as: null,
        reason:
          'html4/sax/test_parser.rb:127 `assert_includes(parser.document.errors, "error_func: %s")` is the `truffleruby_system_libraries?` arm; trails packages its own libxml2, the other arm',
      },
    ],
  "nokogiri:html4/sax/test_parser.rb › TestCase › Nokogiri::HTML4::SAX::Parser › parse_document": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'html4/sax/test_parser.rb:187 `assert_equal([["html", []], ["head", []], ...], ...)` is the `else` of `Nokogiri.uses_libxml?`, the JRuby arm; trails runs on libxml2',
    },
  ],
  "nokogiri:html4/sax/test_parser.rb › TestCase › Nokogiri::HTML4::SAX::Parser › parse_file": [
    {
      kind: "assert_equal",
      value: "n:1120",
      as: null,
      reason:
        "html4/sax/test_parser.rb:34 `assert_equal(1120, ...)` is the `else` of `Nokogiri.uses_libxml?`, the JRuby arm; trails runs on libxml2",
    },
  ],
  "nokogiri:html4/test_document.rb › TestDocument › Nokogiri::HTML4::Document › .parse › ill-formed < character › skips to the next start tag":
    [
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "html4/test_document.rb:803 `assert_equal(1, body.children.length)` is the libxml2 = 2.9.13 arm; trails' libxml2-wasm is >= 2.14.0",
      },
      {
        kind: "assert_equal",
        value: "n:2",
        as: null,
        reason:
          "html4/test_document.rb:805 `assert_equal(2, div.children.length)` is the libxml2 = 2.9.13 arm; trails' libxml2-wasm is >= 2.14.0",
      },
      {
        kind: "assert_equal",
        value: "s:this ",
        as: null,
        reason:
          'html4/test_document.rb:806 `assert_equal("this ", div.children[0].content)` is the libxml2 = 2.9.13 arm; trails\' libxml2-wasm is >= 2.14.0',
      },
      {
        kind: "assert_equal",
        value: "s:div",
        as: null,
        reason:
          'html4/test_document.rb:807 `assert_equal("div", div.children[1].name)` is the libxml2 = 2.9.13 arm; trails\' libxml2-wasm is >= 2.14.0',
      },
      {
        kind: "assert_equal",
        value: "s:second element",
        as: null,
        reason:
          'html4/test_document.rb:808 `assert_equal("second element", div.children[1].content)` is the libxml2 = 2.9.13 arm; trails\' libxml2-wasm is >= 2.14.0',
      },
    ],
  "nokogiri:html4/test_document.rb › TestDocument › Nokogiri::HTML4::Document › does not fail when converting to_html using explicit encoding":
    [
      {
        kind: "assert_equal",
        value: "s:ISO-8859-1",
        as: null,
        reason:
          'html4/test_document.rb:743 `assert_equal "ISO-8859-1", html.encoding.name` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "nokogiri:html4/test_document_encoding.rb › TestNokogiriHtmlDocument › Nokogiri::HTML4::Document › Encoding › encoding":
    [
      {
        kind: "assert_equal",
        value: "s:Shift_JIS",
        as: null,
        reason:
          'html4/test_document_encoding.rb:16 `assert_equal("Shift_JIS", doc.to_html.encoding.name)` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "nokogiri:html4/test_document_fragment.rb › TestDocumentFragment › Nokogiri::HTML4::DocumentFragment › malformed fragment is corrected":
    [
      {
        kind: "assert_pattern",
        value: null,
        as: "assert_match",
        reason:
          "html4/test_document_fragment.rb:200 `assert_pattern { x => pattern }` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with `toMatchObject`",
      },
      {
        kind: "assert_equal",
        value: "s:<div></div>",
        as: null,
        reason:
          'html4/test_document_fragment.rb:209 `assert_equal("<div></div>", fragment.to_s)` is the libxml2 < 2.14.0 arm; trails\' libxml2-wasm is >= 2.14.0',
      },
    ],
  "nokogiri:xml/sax/test_parser.rb › TestCase › Nokogiri::XML::SAX::Parser › encoding › overrides the UTF-8 document's encoding when set via initializer":
    [
      {
        kind: "assert_includes",
        value: "s:error_func: %s",
        as: null,
        reason:
          'xml/sax/test_parser.rb:294 `assert_includes(parser.document.errors, "error_func: %s")` is the `truffleruby_system_libraries?` arm; trails packages its own libxml2, the other arm',
      },
    ],
  "nokogiri:xml/sax/test_parser.rb › TestCase › Nokogiri::XML::SAX::Parser › handles large CDATA": [
    {
      kind: "assert_predicate",
      value: null,
      as: null,
      reason:
        "xml/sax/test_parser.rb:587 `assert_predicate(handler.errors, :empty?)` is the libxml2 < 2.10.3 arm; trails' libxml2-wasm is >= 2.10.3",
    },
  ],
  "nokogiri:xml/sax/test_parser.rb › TestCase › Nokogiri::XML::SAX::Parser › handles parser warnings":
    [
      {
        kind: "assert_equal",
        value: "s:warning_func: %s",
        as: null,
        reason:
          'xml/sax/test_parser.rb:605 `assert_equal("warning_func: %s", ...)` is the `truffleruby_system_libraries?` arm; trails packages its own libxml2, the other arm',
      },
    ],
  "nokogiri:xml/sax/test_parser.rb › TestCase › Nokogiri::XML::SAX::Parser › start_element and end_element are called without namespaces":
    [
      {
        kind: "assert_pattern",
        value: null,
        as: "assert_match",
        reason:
          "xml/sax/test_parser.rb:220 `assert_pattern { x => pattern }` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with `toMatchObject`",
      },
      {
        kind: "assert_pattern",
        value: null,
        as: "assert_match",
        reason:
          "xml/sax/test_parser.rb:227 `assert_pattern { x => pattern }` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with `toMatchObject`",
      },
    ],
  "nokogiri:xml/sax/test_parser.rb › TestCase › Nokogiri::XML::SAX::Parser › start_elements_namespace is called with namespaced attributes":
    [
      {
        kind: "assert_pattern",
        value: null,
        as: "assert_match",
        reason:
          "xml/sax/test_parser.rb:181 `assert_pattern { x => pattern }` is Ruby rightward pattern matching, which has no JS syntax; the port matches the same pattern with `toMatchObject`",
      },
    ],
  "nokogiri:xml/test_attr.rb › TestAttr › set value does not free wrapped children": [
    {
      kind: "refute_valgrind_errors",
      value: null,
      as: null,
      reason:
        "xml/test_attr.rb:131 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
    },
  ],
  "nokogiri:xml/test_attr.rb › TestAttr › set value preserves all wrapped children": [
    {
      kind: "refute_valgrind_errors",
      value: null,
      as: null,
      reason:
        "xml/test_attr.rb:150 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
    },
  ],
  "nokogiri:xml/test_attr.rb › TestAttr › set value with nil in html file": [
    {
      kind: "assert_equal",
      value: 's:foo=""',
      as: null,
      reason:
        'xml/test_attr.rb:84 `assert_equal(%{foo=""}, foo.to_html.strip)` is the `else` of `Nokogiri.uses_libxml?`, the JRuby arm; trails runs on libxml2',
    },
  ],
  "nokogiri:xml/test_attr.rb › TestAttr › value set on uninitialized attr raises without crashing":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_attr.rb:19 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_document.rb › TestDocument › Nokogiri::XML::Document › create element with invalid namespace":
    [
      {
        kind: "assert_raises",
        value: null,
        as: null,
        reason:
          "xml/test_document.rb:221 `assert_raises(Java::OrgW3cDom::DOMException)` is the `if Nokogiri.jruby?` arm; trails is the libxml2 arm",
      },
    ],
  "nokogiri:xml/test_document.rb › TestDocument › Nokogiri::XML::Document › encoding set on uninitialized document raises without crashing":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_document.rb:683 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); a JS heap has no C allocations to check",
      },
    ],
  "nokogiri:xml/test_document.rb › TestDocument › Nokogiri::XML::Document › encoding setter raising":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_document.rb:694 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_document.rb › TestDocument › Nokogiri::XML::Document › ignore unknown namespace":
    [
      {
        kind: "refute",
        value: null,
        as: null,
        reason:
          'xml/test_document.rb:121 `refute(doc.xpath("//foo").first.namespace)` runs only `if Nokogiri.jruby?`; trails is the libxml2 arm, which takes no such branch',
      },
    ],
  "nokogiri:xml/test_document.rb › TestDocument › Nokogiri::XML::Document › inspect object with no data ptr":
    [
      {
        kind: "assert_includes",
        value: "s:(no data)",
        as: null,
        reason:
          'xml/test_document.rb:526 `assert_includes(doc.inspect, "(no data)")` runs only `if doc.respond_to?(:data_ptr?)`, a C-extension probe trails\' Document does not answer',
      },
    ],
  "nokogiri:xml/test_document.rb › TestDocument › Nokogiri::XML::Document › non existent function":
    [
      {
        kind: "assert_includes",
        value: "s:Could not find function: foo",
        as: null,
        reason:
          'xml/test_document.rb:597 `assert_includes(exception.message, "Could not find function: foo")` is the `if Nokogiri.jruby?` arm; trails is the libxml2 >= 2.13 arm',
      },
      {
        kind: "assert_match",
        value: null,
        as: null,
        reason:
          "xml/test_document.rb:601 `assert_match(/xmlXPathCompOpEval: function .* not found/, ...)` is the libxml2 < 2.13 arm; trails' libxml2-wasm is >= 2.13",
      },
    ],
  "nokogiri:xml/test_document_fragment.rb › TestDocumentFragment › Nokogiri::XML::DocumentFragment › for libxml in context memory badness when encountering encoding errors":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_document_fragment.rb:355 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_node.rb › TestNode › Nokogiri::XML::Node › document compare": [
    {
      kind: "assert",
      value: null,
      as: null,
      reason:
        "xml/test_node.rb:497 `assert(result == 1 || result == -1)` is the `libxml2_using_system?` arm; trails packages its own libxml2, the other arm",
    },
  ],
  "nokogiri:xml/test_node.rb › TestNode › Nokogiri::XML::Node › node context parsing of malformed html fragment":
    malformedHtmlFragment(113, 119),
  "nokogiri:xml/test_node.rb › TestNode › Nokogiri::XML::Node › node context parsing of malformed html fragment with recover is corrected":
    malformedHtmlFragment(135, 141),
  "nokogiri:xml/test_schema.rb › TestNokogiriXMLSchema › Nokogiri::XML::Schema › construction › invalid_schema_do_not_raise_exceptions":
    [
      {
        kind: "refute_empty",
        value: null,
        as: null,
        reason:
          "xml/test_schema.rb:68 `refute_empty(xsd.errors)` is in the `if Nokogiri.jruby?` arm; trails runs on libxml2",
      },
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "xml/test_schema.rb:69 `assert_equal(1, ...)` is in the `if Nokogiri.jruby?` arm; trails runs on libxml2",
      },
      {
        kind: "assert_equal",
        value: "n:1",
        as: null,
        reason:
          "xml/test_schema.rb:70 `assert_equal(1, ...)` is in the `if Nokogiri.jruby?` arm; trails runs on libxml2",
      },
    ],
  "nokogiri:xml/test_schema.rb › TestNokogiriXMLSchema › Nokogiri::XML::Schema › validation › validate_invalid_document":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          "xml/test_schema.rb:182 `assert_equal([nil, nil], ...)` is the `else` of `Nokogiri.uses_libxml?`, the JRuby arm; trails runs on libxml2",
      },
    ],
  "nokogiri:xml/test_xinclude.rb › xinclude processing › a wrapped <xi:include> element › in the  namespace › survives processing":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_xinclude.rb:114 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_xinclude.rb › xinclude processing › a wrapped fallback child › in the  namespace › survives processing":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_xinclude.rb:146 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_xinclude.rb › xinclude processing › a wrapped namespace in the subtree › in the  namespace › survives processing":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_xinclude.rb:178 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_xinclude.rb › xinclude processing › defaults safe_copy to true, protecting wrapped nodes":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_xinclude.rb:75 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_xinclude.rb › xinclude processing › do_xinclude called on the include node itself › in the  namespace › survives processing":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_xinclude.rb:237 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
  "nokogiri:xml/test_xinclude.rb › xinclude processing › multiple wrapped top-level includes › in the  namespace › preserves every wrapped include":
    [
      {
        kind: "refute_valgrind_errors",
        value: null,
        as: null,
        reason:
          "xml/test_xinclude.rb:213 `refute_valgrind_errors` counts one assertion for a C-heap check under valgrind (test/helper.rb:281-295); valgrind cannot run on the wasm heap",
      },
    ],
};
