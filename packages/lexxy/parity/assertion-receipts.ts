import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const lexxy: Record<string, AssertionReceipt[]> = {
  "lexxy:system/action_text_load_test.rb › ActionTextLoadTest › loads mixed previewable gallery attachments":
    [
      {
        kind: "assert_selector",
        value: "s:action-text-attachment[content-type='image/webp']",
        as: "assert_equal",
        reason:
          'system/action_text_load_test.rb:26 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
      },
      {
        kind: "assert_selector",
        value: "s:action-text-attachment[content-type='video/mp4']",
        as: "assert_equal",
        reason:
          'system/action_text_load_test.rb:27 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
      },
    ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › authenticated upload fails without auth enabled":
    [
      {
        kind: "assert_selector",
        value: "s:figure.attachment--error",
        as: "assert_operator",
        reason:
          'system/attachments_test.rb:92 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › configure attachment tag name": [
    {
      kind: "assert_selector",
      value: "s:test-attachment",
      as: "assert_operator",
      reason:
        'system/attachments_test.rb:56 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › disable attachments": [
    {
      kind: "assert_button",
      value: "s:Upload files",
      as: "assert_operator",
      reason:
        'system/attachments_test.rb:46 `assert_button` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
    {
      kind: "assert_no_button",
      value: "s:Upload files",
      as: "assert_equal",
      reason:
        'system/attachments_test.rb:49 `assert_no_button` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › load attachment with custom tag": [
    {
      kind: "assert_selector",
      value: "s:bc-attachment",
      as: "assert_operator",
      reason:
        'system/attachments_test.rb:105 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › upload file via file button": [
    {
      kind: "assert_selector",
      value: "s:.attachment__name",
      as: "assert_operator",
      reason:
        'system/attachments_test.rb:40 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
  ],
  "lexxy:system/attachments_test.rb › AttachmentsTest › upload previewable attachment swaps in the preview":
    [
      {
        kind: "assert_selector",
        value:
          "s:figure.attachment--preview[data-content-type='application/pdf'] .attachment__container img",
        as: "assert_operator",
        reason:
          'system/attachments_test.rb:23 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/code_highlighting_test.rb › CodeHighlightingTest › color highlights inside code blocks are preserved in rendered view":
    [
      {
        kind: "assert_selector",
        value: "s:pre[data-language='ruby']",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:20 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
      {
        kind: "assert_selector",
        value: "s:pre mark[style*='background-color']",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:38 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/code_highlighting_test.rb › CodeHighlightingTest › color highlights survive editing the code block and saving":
    [
      {
        kind: "assert_selector",
        value: "s:code mark[style*='background-color']",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:49 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
      {
        kind: "assert_selector",
        value: "s:code",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:15 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
      {
        kind: "assert_selector",
        value: "s:pre[data-language='ruby']",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:20 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
      {
        kind: "assert_selector",
        value: "s:pre mark[style*='background-color']",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:38 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/code_highlighting_test.rb › CodeHighlightingTest › ruby code is highlighted in editor and after saving":
    [
      {
        kind: "assert_selector",
        value: "s:span.code-token__attr",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:15 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
      {
        kind: "assert_selector",
        value: "s:pre[data-language='ruby']",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:20 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
      {
        kind: "assert_selector",
        value: "s:pre span.token.keyword",
        as: "assert_operator",
        reason:
          'system/code_highlighting_test.rb:21 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/color_highlighter_test.rb › ColorHighlighterTest › color highlighting is preserved after saving":
    [
      {
        kind: "assert_selector",
        value: "s:mark[style='background-color:var(--highlight-bg-1);']",
        as: "assert_operator",
        reason:
          'system/color_highlighter_test.rb:25 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/mention_round_trip_test.rb › MentionRoundTripTest › mention attachment round-trips through edit, save, show, and re-edit":
    [
      {
        kind: "assert_selector",
        value:
          's:action-text-attachment[sgid][content-type="application/vnd.actiontext.mention"] bc-mention[gid=""]',
        as: "assert_operator",
        reason:
          'system/mention_round_trip_test.rb:16 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/ordered_list_numbering_test.rb › OrderedListNumberingTest › ordered list numbering offset round-trips through edit, save, show, and re-edit":
    [
      {
        kind: "assert_selector",
        value: "s:ol[start='2'] li",
        as: "assert_operator",
        reason:
          'system/ordered_list_numbering_test.rb:13 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
      },
    ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › comma selects the focused option and preserves the comma":
    [
      {
        kind: "assert_text",
        value: "s:,",
        as: "assert_includes",
        reason:
          'system/prompts_test.rb:59 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
      },
    ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › configure space support in searches": [
    {
      kind: "assert_text",
      value: "s:Peter Johnson",
      as: "assert_includes",
      reason:
        'system/prompts_test.rb:80 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › global custom content-type of mentions": [
    {
      kind: "assert_selector",
      value: 's:action-text-attachment[content-type="application/vnd.myapp.mention"]',
      as: "assert_operator",
      reason:
        'system/prompts_test.rb:166 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
    {
      kind: "assert_no_selector",
      value: 's:action-text-attachment[content-type="application/vnd.actiontext.mention"]',
      as: "assert_equal",
      reason:
        'system/prompts_test.rb:167 `assert_no_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › multichar prompt not triggered without space":
    [
      {
        kind: "assert_no_css",
        value: "s:.lexxy-prompt-menu--visible",
        as: "assert_equal",
        reason:
          'system/prompts_test.rb:109 `assert_no_css` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
      },
    ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › multichar prompt preceded by space": [
    {
      kind: "assert_text",
      value: "s:Group 0",
      as: "assert_includes",
      reason:
        'system/prompts_test.rb:102 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › prompt does not trigger inside code block": [
    {
      kind: "assert_no_css",
      value: "s:.lexxy-prompt-menu--visible",
      as: "assert_equal",
      reason:
        'system/prompts_test.rb:109 `assert_no_css` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › prompt with multiple attachables": [
    {
      kind: "assert_selector",
      value: 's:action-text-attachment[content-type="application/vnd.actiontext.group_mention"]',
      as: "assert_equal",
      reason:
        'system/prompts_test.rb:92 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › remote filtering prompt with editable-text insertion":
    [
      {
        kind: "assert_text",
        value: null,
        as: "assert_includes",
        reason:
          'system/prompts_test.rb:43 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
      },
    ],
  "lexxy:system/prompts_test.rb › ActionTextLoadTest › space support in multichar triggers": [
    {
      kind: "assert_text",
      value: "s:Peter Johnson",
      as: "assert_includes",
      reason:
        'system/prompts_test.rb:80 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
  ],
  "lexxy:system/tables_test.rb › TableTest › tables render with action text": [
    {
      kind: "assert_no_selector",
      value: "s:lexxy-editor",
      as: "assert_equal",
      reason:
        'system/tables_test.rb:14 `assert_no_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/trix/from_lexxy_to_trix_test.rb › Trix::FromLexxyToTrixTest › attachment": [
    {
      kind: "assert_text",
      value: "s:Post was successfully created.",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:15 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:With image",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:40 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_operator",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:41 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
    {
      kind: "assert_text",
      value: "s:Post was successfully updated.",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:22 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:With image edited",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:50 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_operator",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:41 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
  ],
  "lexxy:system/trix/from_lexxy_to_trix_test.rb › Trix::FromLexxyToTrixTest › gallery": [
    {
      kind: "assert_selector",
      value: "s:.attachment-gallery",
      as: "assert_operator",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:61 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
    {
      kind: "assert_text",
      value: "s:Post was successfully created.",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:15 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:With gallery",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:67 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_equal",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:41 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
    {
      kind: "assert_text",
      value: "s:Post was successfully updated.",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:22 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:With gallery edited",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:77 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_equal",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:41 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/trix/from_lexxy_to_trix_test.rb › Trix::FromLexxyToTrixTest › rich text": [
    {
      kind: "assert_text",
      value: "s:Post was successfully created.",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:15 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:Post was successfully updated.",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:22 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:Hello from Lexxy and Trix",
      as: "assert_includes",
      reason:
        'system/trix/from_lexxy_to_trix_test.rb:23 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
  ],
  "lexxy:system/trix/from_trix_to_lexxy_test.rb › Trix::FromTrixToLexxyTest › attachment": [
    {
      kind: "assert_text",
      value: "s:Hello from Trix",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:16 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:figure.attachment",
      as: "assert_operator",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:38 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
    {
      kind: "assert_text",
      value: "s:Post was successfully created.",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:15 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_operator",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:44 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
    {
      kind: "assert_text",
      value: "s:Hello from Trix",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:16 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_operator",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:44 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBeGreaterThan(0)`',
    },
  ],
  "lexxy:system/trix/from_trix_to_lexxy_test.rb › Trix::FromTrixToLexxyTest › gallery": [
    {
      kind: "assert_text",
      value: "s:Hello from Trix",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:16 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:figure.attachment",
      as: "assert_equal",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:38 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
    {
      kind: "assert_text",
      value: "s:Post was successfully created.",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:15 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_equal",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:44 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
    {
      kind: "assert_text",
      value: "s:Hello from Trix",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:16 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_selector",
      value: "s:action-text-attachment[content-type='image/png']",
      as: "assert_equal",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:44 `assert_selector` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(count).toBe(n)`',
    },
  ],
  "lexxy:system/trix/from_trix_to_lexxy_test.rb › Trix::FromTrixToLexxyTest › rich text": [
    {
      kind: "assert_text",
      value: "s:Post was successfully created.",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:15 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:Hello from Trix",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:16 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
    {
      kind: "assert_text",
      value: "s:Hello from Trix and Lexxy",
      as: "assert_includes",
      reason:
        'system/trix/from_trix_to_lexxy_test.rb:26 `assert_text` is Capybara\'s matcher, which trails does not port (packages/actionpack/CLAUDE.md, "System testing runs on Vitest"); its Vitest spelling is `expect.poll(innerText).toContain(text)`',
    },
  ],
};
