import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const encoding = (line: number): AssertionReceipt => ({
  kind: "must_equal",
  value: null,
  as: null,
  reason: `linkable_test.rb:${line} \`_(escaped.encoding).must_equal expected.encoding\` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either"), so there is no value to compare`,
});

const camelCased = (line: number, value: string): AssertionReceipt => ({
  kind: "must_equal",
  value: `s:${value}`,
  as: "must_equal",
  reason: `loaders_test.rb:${line} \`must_equal :${value}\` — the expected value is a method name, which trails spells in camelCase (CLAUDE.md, "Casing is translated, never mirrored"), so the literal differs by casing only`,
});

export const pagy: Record<string, AssertionReceipt[]> = {
  "pagy:pagy/modules/abilities/linkable_test.rb › Pagy::Linkable Specs › QueryUtils › escapes like URI.encode_www_form_component":
    [encoding(24)],
  "pagy:pagy/modules/abilities/linkable_test.rb › Pagy::Linkable Specs › QueryUtils › escapes random strings like URI.encode_www_form_component":
    [encoding(37)],
  "pagy:pagy/modules/console_test.rb › Pagy::Console › included › includes Pagy::Paginator": [
    {
      kind: "must_be",
      value: "s:<",
      as: "assert",
      reason:
        "console_test.rb:26 `_(MockContext).must_be :<, Pagy::Method` — a JS class answers no `<` operator, so `Module#<` is `rbClassInheritedP` and the port asserts its result is truthy",
    },
  ],
  "pagy:pagy/toolbox/helpers/loaders_test.rb › Pagy::Helpers Loader Specs › aliases methods to the loader":
    [
      camelCased(39, "_pagy_loader_for_page_url"),
      camelCased(42, "_pagy_loader_for_bootstrap_series_nav"),
    ],
};
