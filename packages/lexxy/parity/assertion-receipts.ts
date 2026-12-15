import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

type Row = [line: number, kind: string, value: string | null, as: string];

const capybaraMatchers: Record<string, Row[]> = {
  "lexxy:system/action_text_load_test.rb › ActionTextLoadTest › loads mixed previewable gallery attachments":
    [
      [
        26,
        "assert_selector",
        "s:action-text-attachment[content-type='image/webp']",
        "assert_equal",
      ],
      [27, "assert_selector", "s:action-text-attachment[content-type='video/mp4']", "assert_equal"],
    ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › authenticated upload fails without auth enabled":
    [[92, "assert_selector", "s:figure.attachment--error", "assert_operator"]],
  "lexxy:system/attachments_test.rb › AttachmentsTest › configure attachment tag name": [
    [56, "assert_selector", "s:test-attachment", "assert_operator"],
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › disable attachments": [
    [46, "assert_button", "s:Upload files", "assert_operator"],
    [49, "assert_no_button", "s:Upload files", "assert_equal"],
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › load attachment with custom tag": [
    [105, "assert_selector", "s:bc-attachment", "assert_operator"],
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › upload file via file button": [
    [40, "assert_selector", "s:.attachment__name", "assert_operator"],
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › upload previewable attachment swaps in the preview":
    [
      [
        23,
        "assert_selector",
        "s:figure.attachment--preview[data-content-type='application/pdf'] .attachment__container img",
        "assert_operator",
      ],
    ],
  "lexxy:system/code_highlighting_test.rb › CodeHighlightingTest › color highlights inside code blocks are preserved in rendered view":
    [
      [37, "assert_selector", "s:pre[data-language='ruby']", "assert_operator"],
      [38, "assert_selector", "s:pre mark[style*='background-color']", "assert_operator"],
    ],
  "lexxy:system/code_highlighting_test.rb › CodeHighlightingTest › color highlights survive editing the code block and saving":
    [
      [49, "assert_selector", "s:code mark[style*='background-color']", "assert_operator"],
      [49, "assert_selector", "s:code", "assert_operator"],
      [59, "assert_selector", "s:pre[data-language='ruby']", "assert_operator"],
      [60, "assert_selector", "s:pre mark[style*='background-color']", "assert_operator"],
    ],
  "lexxy:system/code_highlighting_test.rb › CodeHighlightingTest › ruby code is highlighted in editor and after saving":
    [
      [15, "assert_selector", "s:span.code-token__attr", "assert_operator"],
      [20, "assert_selector", "s:pre[data-language='ruby']", "assert_operator"],
      [21, "assert_selector", "s:pre span.token.keyword", "assert_operator"],
    ],
  "lexxy:system/color_highlighter_test.rb › ColorHighlighterTest › color highlighting is preserved after saving":
    [
      [
        25,
        "assert_selector",
        "s:mark[style='background-color:var(--highlight-bg-1);']",
        "assert_operator",
      ],
    ],
  "lexxy:system/mention_round_trip_test.rb › MentionRoundTripTest › mention attachment round-trips through edit, save, show, and re-edit":
    [
      [
        16,
        "assert_selector",
        's:action-text-attachment[sgid][content-type="application/vnd.actiontext.mention"] bc-mention[gid=""]',
        "assert_operator",
      ],
    ],
  "lexxy:system/ordered_list_numbering_test.rb › OrderedListNumberingTest › ordered list numbering offset round-trips through edit, save, show, and re-edit":
    [[13, "assert_selector", "s:ol[start='2'] li", "assert_operator"]],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › comma selects the focused option and preserves the comma":
    [[59, "assert_text", "s:,", "assert_includes"]],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › configure space support in searches": [
    [80, "assert_text", "s:Peter Johnson", "assert_includes"],
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › global custom content-type of mentions": [
    [
      166,
      "assert_selector",
      's:action-text-attachment[content-type="application/vnd.myapp.mention"]',
      "assert_operator",
    ],
    [
      167,
      "assert_no_selector",
      's:action-text-attachment[content-type="application/vnd.actiontext.mention"]',
      "assert_equal",
    ],
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › multichar prompt not triggered without space":
    [[109, "assert_no_css", "s:.lexxy-prompt-menu--visible", "assert_equal"]],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › multichar prompt preceded by space": [
    [102, "assert_text", "s:Group 0", "assert_includes"],
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › prompt does not trigger inside code block": [
    [116, "assert_no_css", "s:.lexxy-prompt-menu--visible", "assert_equal"],
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › prompt with multiple attachables": [
    [
      92,
      "assert_selector",
      's:action-text-attachment[content-type="application/vnd.actiontext.group_mention"]',
      "assert_equal",
    ],
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › remote filtering prompt with editable-text insertion":
    [[43, "assert_text", null, "assert_includes"]],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › space support in multichar triggers": [
    [124, "assert_text", "s:Peter Johnson", "assert_includes"],
  ],
  "lexxy:system/tables_test.rb › TableTest › tables render with action text": [
    [14, "assert_no_selector", "s:lexxy-editor", "assert_equal"],
  ],
  "lexxy:system/trix/from_lexxy_to_trix_test.rb › Trix::FromLexxyToTrixTest › attachment": [
    [39, "assert_text", "s:Post was successfully created.", "assert_includes"],
    [40, "assert_text", "s:With image", "assert_includes"],
    [
      41,
      "assert_selector",
      "s:action-text-attachment[content-type='image/png']",
      "assert_operator",
    ],
    [49, "assert_text", "s:Post was successfully updated.", "assert_includes"],
    [50, "assert_text", "s:With image edited", "assert_includes"],
    [
      41,
      "assert_selector",
      "s:action-text-attachment[content-type='image/png']",
      "assert_operator",
    ],
  ],
  "lexxy:system/trix/from_lexxy_to_trix_test.rb › Trix::FromLexxyToTrixTest › gallery": [
    [61, "assert_selector", "s:.attachment-gallery", "assert_operator"],
    [66, "assert_text", "s:Post was successfully created.", "assert_includes"],
    [67, "assert_text", "s:With gallery", "assert_includes"],
    [68, "assert_selector", "s:action-text-attachment[content-type='image/png']", "assert_equal"],
    [76, "assert_text", "s:Post was successfully updated.", "assert_includes"],
    [77, "assert_text", "s:With gallery edited", "assert_includes"],
    [68, "assert_selector", "s:action-text-attachment[content-type='image/png']", "assert_equal"],
  ],
  "lexxy:system/trix/from_lexxy_to_trix_test.rb › Trix::FromLexxyToTrixTest › rich text": [
    [15, "assert_text", "s:Post was successfully created.", "assert_includes"],
    [22, "assert_text", "s:Post was successfully updated.", "assert_includes"],
    [23, "assert_text", "s:Hello from Lexxy and Trix", "assert_includes"],
  ],
  "lexxy:system/trix/from_trix_to_lexxy_test.rb › Trix::FromTrixToLexxyTest › attachment": [
    [37, "assert_text", "s:Hello from Trix", "assert_includes"],
    [38, "assert_selector", "s:figure.attachment", "assert_operator"],
    [43, "assert_text", "s:Post was successfully created.", "assert_includes"],
    [
      44,
      "assert_selector",
      "s:action-text-attachment[content-type='image/png']",
      "assert_operator",
    ],
    [37, "assert_text", "s:Hello from Trix", "assert_includes"],
    [
      44,
      "assert_selector",
      "s:action-text-attachment[content-type='image/png']",
      "assert_operator",
    ],
  ],
  "lexxy:system/trix/from_trix_to_lexxy_test.rb › Trix::FromTrixToLexxyTest › gallery": [
    [63, "assert_text", "s:Hello from Trix", "assert_includes"],
    [64, "assert_selector", "s:figure.attachment", "assert_equal"],
    [69, "assert_text", "s:Post was successfully created.", "assert_includes"],
    [70, "assert_selector", "s:action-text-attachment[content-type='image/png']", "assert_equal"],
    [63, "assert_text", "s:Hello from Trix", "assert_includes"],
    [70, "assert_selector", "s:action-text-attachment[content-type='image/png']", "assert_equal"],
  ],
  "lexxy:system/trix/from_trix_to_lexxy_test.rb › Trix::FromTrixToLexxyTest › rich text": [
    [15, "assert_text", "s:Post was successfully created.", "assert_includes"],
    [16, "assert_text", "s:Hello from Trix", "assert_includes"],
    [26, "assert_text", "s:Hello from Trix and Lexxy", "assert_includes"],
  ],
};

export const lexxy: Record<string, AssertionReceipt[]> = Object.fromEntries(
  Object.entries(capybaraMatchers).map(([key, rows]) => [
    key,
    rows.map(([line, kind, value, as]) => ({
      kind,
      value,
      as,
      reason: `${key.split(" › ")[0].slice("lexxy:".length)}:${line} \`${kind}\` is Capybara's matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest")`,
    })),
  ]),
);
