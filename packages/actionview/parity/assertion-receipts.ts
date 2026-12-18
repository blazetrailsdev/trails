import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const actionview: Record<string, AssertionReceipt[]> = {
  "actionview:actionpack/controller/render_test.rb › RenderTest › line offset with annotations enabled":
    [
      {
        kind: "assert_equal",
        value: "s:2",
        as: "assert_equal",
        reason:
          'actionpack/controller/render_test.rb:1541 `assert_equal "2", $1` counts the newline erb.rb:89\'s annotation preamble adds; one precompiled module serves both annotation modes, so its source map names line 1 (packages/actionview/CLAUDE.md, "An annotated template keeps its source-mapped line (`ERB#call`\'s preamble)")',
      },
    ],
  "actionview:template/date_helper_test.rb › DateHelperTest › object select html safety": [
    {
      kind: "assert_predicate",
      value: null,
      as: null,
      reason:
        'template/date_helper_test.rb:3670 `time_select` over a Date reaches `Date#min` through `send`, a private method (`date_core.c:9759`); a JS method entry carries no visibility, so porting it would make every Date `respond_to?(:min)` (docs/porting/visibility.md, "Method visibility is compile-time only")',
    },
  ],
  "actionview:template/form_collections_helper_test.rb › FormCollectionsHelperTest › collection check boxes correctly builds unique DOM IDs for float values":
    [
      {
        kind: "assert_select",
        value: "s:label[for=user_name_1_0]",
        as: null,
        reason:
          'Ruby `1.0.to_s` is "1.0" (`numeric.c:1059`); `1.0` and `1` are one JS number, so the helper renders `1` and no `user_name_1_0` element exists to select (template/form_collections_helper_test.rb:326)',
      },
      {
        kind: "assert_select",
        value: 's:input#user_name_1_0[type=checkbox][value="1.0"]',
        as: null,
        reason:
          'Ruby `1.0.to_s` is "1.0" (`numeric.c:1059`); `1.0` and `1` are one JS number, so the helper renders `1` and no `user_name_1_0` element exists to select (template/form_collections_helper_test.rb:328)',
      },
    ],
  "actionview:template/form_collections_helper_test.rb › FormCollectionsHelperTest › collection radio correctly builds unique DOM IDs for float values":
    [
      {
        kind: "assert_select",
        value: "s:label[for=user_name_1_0]",
        as: null,
        reason:
          'Ruby `1.0.to_s` is "1.0" (`numeric.c:1059`); `1.0` and `1` are one JS number, so the helper renders `1` and no `user_name_1_0` element exists to select (template/form_collections_helper_test.rb:57)',
      },
      {
        kind: "assert_select",
        value: 's:input#user_name_1_0[type=radio][value="1.0"]',
        as: null,
        reason:
          'Ruby `1.0.to_s` is "1.0" (`numeric.c:1059`); `1.0` and `1` are one JS number, so the helper renders `1` and no `user_name_1_0` element exists to select (template/form_collections_helper_test.rb:59)',
      },
    ],
  "actionview:template/form_helper_test.rb › FormHelperTest › explicit id": [
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1440)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1444)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1448)",
    },
  ],
  "actionview:template/form_helper_test.rb › FormHelperTest › explicit name": [
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1413)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1417)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1421)",
    },
  ],
  "actionview:template/form_helper_test.rb › FormHelperTest › index with nil id": [
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1533)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1537)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1541)",
    },
  ],
  "actionview:template/form_helper_test.rb › FormHelperTest › nil id": [
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1475)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1479)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1483)",
    },
    {
      kind: "assert_dom_equal",
      value: null,
      as: null,
      reason:
        "Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (template/form_helper_test.rb:1487)",
    },
  ],
  "actionview:template/output_safety_helper_test.rb › OutputSafetyHelperTest › safe_join should return the safe string separated by $, when second argument is not passed":
    [
      {
        kind: "assert_equal",
        value: "s:a|b",
        as: null,
        reason:
          "Ruby's `$,` output field separator is a process global that `safe_join` reads as its default `sep` (`output_safety_helper.rb:33`); JS has no output field separator to set, so there is no `|` default to join with (template/output_safety_helper_test.rb:50)",
      },
    ],
  "actionview:template/render_test.rb › render location conditional append 2": [
    {
      kind: "assert_instance_of",
      value: null,
      as: "assert_equal",
      reason:
        "template/render_test.rb:254 `assert_instance_of Integer` — a Ruby Integer is a JS number primitive, which is not `instanceof` any class, so the port asserts `rbObjClass` answers `rbCInteger`",
    },
  ],
  "actionview:template/tag_helper_test.rb › TagHelperTest › content tag": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (CLAUDE.md § "A Ruby Symbol is a JS string, never a JS `Symbol`"; template/tag_helper_test.rb:220)',
    },
  ],
  "actionview:template/tag_helper_test.rb › TagHelperTest › tag builder with content": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'Ruby distinguishes a String option key from a Symbol one; a JS object has one key type, so the string-key and symbol-key calls are the same call and the cross-check has nothing to compare (CLAUDE.md § "A Ruby Symbol is a JS string, never a JS `Symbol`"; template/tag_helper_test.rb:233)',
    },
  ],
  "actionview:template/template_test.rb › TestERBTemplate › no magic comment word with utf 8": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'template/template_test.rb:150 `render.encoding` is Encoding::UTF_8 — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
    },
  ],
  "actionview:template/template_test.rb › TestERBTemplate › strict locals with non ascii default values":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'template/template_test.rb:344 `source.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'template/template_test.rb:347 `render.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "actionview:template/template_test.rb › TestERBTemplate › strict locals with non ascii default values and ascii only body":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'template/template_test.rb:354 `source.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'template/template_test.rb:357 `render.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
};

const HTML4_REASON =
  'selector_assertions_test.rb:323-351 asserts the HTML4 parser\'s output under `with_default_html_version(:html4)` and `html_version: :html4`; trails parses HTML5 only (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only")';

const HTML4_ARM: AssertionReceipt = {
  kind: "assert_select_encoded",
  value: null,
  as: null,
  reason: HTML4_REASON,
};

const HTML4_EQUAL: AssertionReceipt = {
  kind: "assert_equal",
  value: null,
  as: null,
  reason: HTML4_REASON,
};

const PARSER_HTML4_REASON =
  'parser_selection_test.rb:9-73 `assert_equal(Nokogiri::HTML4::Document, Rails::Dom::Testing.html_document(html_version: :html4))` and its fragment twin; trails has no HTML4 parser and the `:html4` arm raises `NotImplementedError` (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only")';

const PARSER_HTML4_EQUAL: AssertionReceipt = {
  kind: "assert_equal",
  value: null,
  as: null,
  reason: PARSER_HTML4_REASON,
};

const NIE_HTML4_REASON =
  'dom_assertions_test.rb:207 `assert_nothing_raised { assert_dom_equal(@html4_result, @input, html_version: :html4) }`; trails has no HTML4 parser and the `:html4` arm raises `NotImplementedError` (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only")';

export const railsDomTesting: Record<string, AssertionReceipt[]> = {
  "rails-dom-testing:dom_assertions_test.rb › DomAssertionsHtmlParserSelectionTest › raise NotImplementedError html5 when not supported":
    [
      { kind: "assert_nothing_raised", value: null, as: null, reason: NIE_HTML4_REASON },
      { kind: "assert_dom_equal", value: null, as: null, reason: NIE_HTML4_REASON },
    ],
  "rails-dom-testing:parser_selection_test.rb › DomTestingParserSelectionTest › with default html4":
    [PARSER_HTML4_EQUAL, PARSER_HTML4_EQUAL, PARSER_HTML4_EQUAL, PARSER_HTML4_EQUAL],
  "rails-dom-testing:parser_selection_test.rb › DomTestingParserSelectionTest › with default html5":
    [PARSER_HTML4_EQUAL, PARSER_HTML4_EQUAL],
  "rails-dom-testing:parser_selection_test.rb › DomTestingParserSelectionTest › with invalid default":
    [PARSER_HTML4_EQUAL, PARSER_HTML4_EQUAL],
  "rails-dom-testing:selector_assertions_test.rb › AssertSelectTest › feed item encoded with html version":
    [
      { kind: "assert_select", value: "s:root contents", as: null, reason: HTML4_REASON },
      HTML4_ARM,
      HTML4_EQUAL,
      HTML4_ARM,
      HTML4_EQUAL,
      HTML4_ARM,
      HTML4_EQUAL,
      HTML4_ARM,
      HTML4_EQUAL,
    ],
};
