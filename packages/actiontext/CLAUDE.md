# actiontext — Claude guide

Rules that bind only inside `packages/actiontext`. The repo-wide rules are in
the root [CLAUDE.md](../../CLAUDE.md).

## `RichText`'s `blank?` / `present?` / `empty?` read a loaded plain text

`RichText` delegates `blank?`, `empty?` and `present?` to `to_plain_text`
(`vendor/rails/v8.1.4.1/actiontext/app/models/action_text/rich_text.rb:92`), which
renders each attachment and so reaches a GlobalID lookup. That is async here,
and `Base` declares `isBlank` / `isPresent` sync, as activesupport's
`isBlank(record)` reads them. So the three predicates are sync and read the
plain text the last `await richText.toPlainText()` computed for a `body` with
the same HTML, and `before_save` awaits it after `canonicalized`, so a saved
record answers them (ActiveStorage's presence validation of `embeds`' record
reads `blank?`). A `nil` body answers blank with no load, and any other unloaded body
raises `RuntimeError`, as `attached/one.rb`'s unloaded attachment does
(packages/activestorage/CLAUDE.md). `has_rich_text`'s `store_if_blank: false`
writer reads `name?` through the same predicate on the loaded association, and
the async `isName` awaits the association and its plain text first. Ruled by
the operator on 2026-11-13.

## `action_text_content` runs at `after_initialize` (`run_load_hooks :action_text_content`)

The last line of
`vendor/rails/v8.1.4.1/actiontext/lib/action_text/content.rb` runs
`ActiveSupport.run_load_hooks :action_text_content, ActionText::Content`, and
Rails autoloads that file, so the hook fires at the first reference to
`ActionText::Content` or at the eager load. An ES import has no first reference:
`content.ts` is evaluated before the application's initializers. Run there, an
`on_load(:action_text_content)` block would come before the application's
`to_prepare` blocks, and lexxy's reads the allow-lists those blocks assign
(`vendor/lexxy/v0.9.24/lib/lexxy/engine.rb:53-55`).

So `engine.ts` runs the hook in an `after_initialize` block. Two differences
follow: code that imports `@blazetrails/actiontext` and boots no application never
gets the hook, and a booted application gets it even if nothing names `Content`.
The `@inventedArm afterInitialize — PERMANENT` receipt above that block in
`packages/actiontext/lib/engine.ts` is against this section. Ruled by the operator
on 2027-01-01.
