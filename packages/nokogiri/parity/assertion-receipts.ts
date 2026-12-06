import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const nokogiri: Record<string, AssertionReceipt[]> = {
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
};
