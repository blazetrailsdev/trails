/**
 * Shared naming conventions for Ruby → TypeScript mapping.
 * Used by compare.ts and lint-deps.ts.
 */

import * as path from "path";
import { PLURAL_PREDICATE_ALIAS_ROWS } from "../../ruby-compat/lib/symbol.js";

/**
 * The words TS cannot spell as a binding name (`arguments` / `eval` are
 * unusable in strict mode). A Ruby local, parameter, or kwarg binding with one
 * of these names is ported with a trailing underscore: `I18n.translate`'s
 * `throw:` kwarg (`vendor/i18n/v1.14.8/lib/i18n.rb:212`) binds `throw_`. The
 * call-args gate reads `throw_` as Ruby `throw`; any other spelling is a
 * rename and keeps reporting.
 */
export const JS_RESERVED_WORDS: ReadonlySet<string> = new Set(
  (
    "arguments await break case catch class const continue debugger default delete do else " +
    "enum eval export extends false finally for function if implements import in instanceof " +
    "interface let new null package private protected public return static super switch this " +
    "throw true try typeof var void while with yield"
  ).split(" "),
);

/**
 * Token-level Ruby→TS renames applied before camelization.
 *
 * `erb` → `tse`: trails uses a `.tse` (Trails Server Embedded) template
 * extension in place of Rails' `.erb` — see the tasks repo's `archive/trails-docs/actionview-100-percent.md`.
 * There is no `erb` anywhere in trails: the rename fires on an underscore
 * boundary AND on a CamelCase one, so a constant fragment carries it too
 * (`ERBUtilTest` → `TSEUtilTest`) rather than only `erb_util` → `tseUtil`.
 * `verb` / `superb` / `Herb` are untouched — the token still has to start at
 * the identifier or just after an underscore.
 *
 * There is no exception for test names. `test "ERB::Util.html_escape should
 * escape unsafe characters"` (activesupport/test/core_ext/string_ext_test.rb:1086)
 * is `it("TSE::Util.html_escape should escape unsafe characters")` in
 * string-ext.test.ts. It still credits: `normalizeErb` in
 * packages/parity/lib/test-compare/compare.ts applies this table to both sides of the
 * comparison, so the Ruby name and the TSE-spelled trails name normalize to
 * the same key. `ERB` survives in trails only where the text quotes the Ruby
 * side — a JSDoc `Mirrors:` line naming `ERB::Util`, a Rails path like
 * `core_ext/erb/util.rb`, or fixtures-compare's statuses for Rails YAML that
 * genuinely is ERB.
 *
 * Applied to every identifier that flows through `snakeToCamel` —
 * currently Ruby method names (via `rubyMethodToTs`) and constant
 * fragments embedded in dot-notation method names like
 * `visit_Arel_Nodes_X`. File paths get the equivalent substitution in
 * `rubyFileToTs` below, derived from this same table.
 */
export const TOKEN_RENAMES: Record<string, string> = {
  erb: "tse",
  // A Ruby source file is a TypeScript one: I18n::Backend::Base#load_rb
  // (i18n/lib/i18n/backend/base.rb:254) loads a translation file written in
  // Ruby, and its port loads one written in JS, dispatched off the `.js`
  // extension by `load_file`.
  rb: "js",
  ERB: "TSE",
  Erb: "Tse",
  // irb is Interactive Ruby; the trails console evaluates TypeScript, so
  // `IRBConsole` (railties/lib/rails/commands/console/irb_console.rb) and the
  // irb port it drives are spelled TSREPL.
  irb: "tsrepl",
  IRB: "TSREPL",
  Irb: "Tsrepl",
  // trails lints with ESLint, never RuboCop: `apply_rubocop_autocorrect_after_generate!`
  // (railties/lib/rails/configuration.rb:134-139), `skip_rubocop?`
  // (generators/app_base.rb:392-393) and `create_rubocop_file`
  // (generators/rails/app/app_generator.rb:393-395) credit at the ESLint spelling.
  rubocop: "eslint",
  RuboCop: "ESLint",
  Rubocop: "Eslint",
  capybara: "vitest",
  Capybara: "Vitest",
  yarn: "pnpm",
  Yarn: "Pnpm",
  rails: "trails",
  Rails: "Trails",
  RAILS: "TRAILS",
  ViteRuby: "ViteAssets",
  ViteRails: "ViteTrails",
};

/**
 * Per-class TS renames that don't fit the systematic alias patterns
 * (`Abstract<X>`, `Base<X>`, `ActiveModel<X>`, `<X>Type`). Keyed by the Ruby
 * short name → the literal TS class name in the expected file.
 *
 * - `Name` → `ModelName`: Rails `ActiveModel::Name` (`naming.rb:9`). `Name`
 *   alone is too generic in TS, where the class is a flat package export
 *   rather than a constant nested under `ActiveModel`, so it keeps the `Model`
 *   prefix its Ruby namespace supplies.
 * - `Registry` → `TypeRegistry`: `ActiveModel::Type::Registry`
 *   (`type/registry.rb:5`), same rationale under `ActiveModel::Type`.
 * - `Railtie` → `Trailtie`: trails railties are not `Rails::Railtie`
 *   subclasses; the pun name signals that distinction across all packages.
 * - `Railties` → `Trailties`: the same pun on a namespace module
 *   (`AbstractController::Railties`, `abstract_controller/railties/`), as the
 *   `railties` path segment already reads `trailties`.
 * - `Rails` → `Trails`: top-level `module Rails` (`railties/lib/rails.rb`)
 *   maps to the `Trails` global in `packages/trailties/lib/trails.ts`.
 * - `ViteRuby` → `ViteAssets`: vite_ruby is ported as
 *   `@blazetrails/vite-assets`, and no TS name spells Ruby (CLAUDE.md,
 *   "importmap-rails and propshaft are out of scope").
 * - `ViteRails` → `ViteTrails`: vite_rails is ported as
 *   `@blazetrails/vite-trails`; the token rename does not split a compound
 *   constant, so it is spelled here.
 *
 * Both parity tools read this one table: `parity:api` resolves the Ruby class
 * to its TS declaration through it, and `parity:api:extra` admits the renamed
 * spelling as the faithful port of that Ruby constant. Encoding it in only one
 * of them is what left `ModelName` matching at 100% in the first while scoring
 * `novel` in the second.
 */
export const TS_CLASS_RENAMES: Record<string, string> = {
  Name: "ModelName",
  Railtie: "Trailtie",
  Railties: "Trailties",
  Rails: "Trails",
  Registry: "TypeRegistry",
  GemfileEntry: "PackageEntry",
  ViteRuby: "ViteAssets",
  ViteRails: "ViteTrails",
};

/**
 * Alternation built from `TOKEN_RENAMES` itself, so an entry added to the table
 * can never be dead code — the regex used to restate the token list and the two
 * drifted (the `rb` entry sat unreachable on main until #6043 widened the
 * literal). Longest key first so a longer token beats a shorter one that
 * suffixes it (`erb` must win over `rb`), and keys are escaped so a future entry
 * containing a metacharacter cannot corrupt the pattern.
 */
/** Longest key first (`erb` must beat `rb`), each escaped. */
function tokenRenameAlternation(): string {
  return Object.keys(TOKEN_RENAMES)
    .sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
}

const TOKEN_RENAME_PATTERN = new RegExp(`(^|_)(${tokenRenameAlternation()})(?=_|$|[A-Z])`, "g");

/**
 * The same table over file paths, which by this point are kebab-cased — so the
 * boundary is `\b` rather than the identifier form's `_`-anchor plus
 * CamelCase lookahead. Two patterns, one table: an entry added to
 * `TOKEN_RENAMES` used to reach method names and silently not file paths,
 * which is exactly how the `rb` entry sat dead between #6017 and #6043.
 */
const FILE_TOKEN_RENAME_PATTERN = new RegExp(
  `\\b(${tokenRenameAlternation()})\\b(?!-(?:dom-testing|html-sanitizer|api))`,
  "g",
);

/**
 * Multi-word renames, for a word that is only renamed in these phrases. trails
 * installs through a package manager, never Bundler: `run_bundle`
 * (generators/app_base.rb:705-707), `bundle_command` (:645), `bundle_install?`
 * (:671) and the `skip_bundle` option credit at the install spelling, while
 * `bundle` itself stays free for a JS bundle. vite_ruby is `vite-assets`.
 */
export const PHRASE_RENAMES: Record<string, string> = {
  apply_rails_template: "apply_trails_template",
  run_bundle: "run_install",
  bundle_command: "install_command",
  bundle_install: "install",
  skip_bundle: "skip_install",
  gemfile_entry: "package_entry",
  gemfile_entries: "package_entries",
  edit_gemfile: "edit_package_json",
  vite_ruby: "vite_assets",
};

const PHRASE_RENAME_PATTERN = new RegExp(
  `(^|_)(${Object.keys(PHRASE_RENAMES).join("|")})(?=_|$)`,
  "g",
);

export function applyTokenRenames(snake: string): string {
  return snake
    .replace(PHRASE_RENAME_PATTERN, (_m, pre, phrase: string) => pre + PHRASE_RENAMES[phrase])
    .replace(TOKEN_RENAME_PATTERN, (_m, pre, tok: string) => pre + TOKEN_RENAMES[tok]);
}

function applyFileTokenRenames(segment: string): string {
  return segment.replace(FILE_TOKEN_RENAME_PATTERN, (_m, tok: string) => TOKEN_RENAMES[tok]);
}

export function snakeToCamel(name: string): string {
  // Preserve leading underscores (e.g., _load_from → _loadFrom)
  const match = name.match(/^(_+)/);
  const prefix = match ? match[1] : "";
  const rest = applyTokenRenames(name.slice(prefix.length));
  // Match runs of `_` followed by any letter or digit so Ruby names with
  // capitalized segments (e.g. `visit_Arel_Nodes_SelectStatement`) OR
  // doubled underscores (Ruby's private-alias-target convention, e.g.
  // `visit__regexp`, `visit__no_edges`) collapse to the same camelCase
  // shape — `visit_Arel_Nodes_X → visitArelNodesX`,
  // `visit__regexp → visitRegexp`, `visit__no_edges → visitNoEdges`.
  return prefix + rest.replace(/_+([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

/**
 * Path-segment alias table applied across all framework source roots,
 * before kebab-casing each directory segment and the basename.
 *
 * Trails railties are not `Rails::Railtie` subclasses — the alias signals
 * that distinction (and avoids needing per-package overrides for every
 * framework that ships a `railtie.rb` or a `railties/` directory).
 */
export const PATH_SEGMENT_ALIASES: Record<string, string> = {
  yarn: "pnpm",
  railtie: "trailtie",
  railties: "trailties",
};

/**
 * Ruby files whose TS counterpart does NOT follow the kebab-case path rule,
 * keyed by `<package>:<ruby path>`.
 *
 * An entry here does two things: it names the TS file the Ruby file's methods
 * are measured against, and it makes the Ruby file own a comparison bucket even
 * when Ruby reopens the class/module elsewhere. The second half matters —
 * parity:api buckets an entity's whole method set under the ONE file that
 * first defined a method on it, so a reopening file's methods are otherwise
 * measured against the DEFINING file's TS counterpart and report missing
 * forever no matter what is ported. `inflector/methods.rb` (folded into
 * `inflector/inflections.rb`) and `core_ext/string/inflections.rb` (folded into
 * `core_ext/object/blank.rb`, where `String` is first reopened) are both that
 * shape; trails ports both onto the single `inflector.ts`.
 */
export const RUBY_FILE_TS_OVERRIDES: Record<string, string> = {
  "activesupport:inflector/methods.rb": "inflector.ts",
  "vite-assets:vite_ruby.rb": "vite-assets.ts",
  "vite-trails:vite_rails.rb": "vite-trails.ts",
  "actiontext:content_helper.rb": "app/helpers/action-text/content-helper.ts",
  "actiontext:tag_helper.rb": "app/helpers/action-text/tag-helper.ts",
  "turbo-rails:drive_helper.rb": "app/helpers/turbo/drive-helper.ts",
  "turbo-rails:frames_helper.rb": "app/helpers/turbo/frames-helper.ts",
  "turbo-rails:includes_helper.rb": "app/helpers/turbo/includes-helper.ts",
  "turbo-rails:streams_helper.rb": "app/helpers/turbo/streams-helper.ts",
  "turbo-rails:streams/action_helper.rb": "app/helpers/turbo/streams/action-helper.ts",
  "turbo-rails:streams/stream_name.rb": "app/channels/turbo/streams/stream-name.ts",
  "turbo-rails:streams_channel.rb": "app/channels/turbo/streams-channel.ts",
  "turbo-rails:streams/action_broadcast_job.rb": "app/jobs/turbo/streams/action-broadcast-job.ts",
  "turbo-rails:streams/broadcast_job.rb": "app/jobs/turbo/streams/broadcast-job.ts",
  "turbo-rails:streams/broadcast_stream_job.rb": "app/jobs/turbo/streams/broadcast-stream-job.ts",
  "turbo-rails:frames/frame_request.rb": "app/controllers/turbo/frames/frame-request.ts",
  "turbo-rails:immediate_debouncer.rb": "app/models/turbo/immediate-debouncer.ts",
  "turbo-rails:request_id_tracking.rb": "app/controllers/concerns/turbo/request-id-tracking.ts",
  "turbo-rails:streams/broadcasts.rb": "app/channels/turbo/streams/broadcasts.ts",
  "turbo-rails:streams/turbo_streams_tag_builder.rb":
    "app/controllers/turbo/streams/turbo-streams-tag-builder.ts",
  "actionmailbox:base_controller.rb": "app/controllers/action-mailbox/base-controller.ts",
  "actionmailbox:ingresses/mailgun/inbound_emails_controller.rb":
    "app/controllers/action-mailbox/ingresses/mailgun/inbound-emails-controller.ts",
  "actionmailbox:ingresses/mandrill/inbound_emails_controller.rb":
    "app/controllers/action-mailbox/ingresses/mandrill/inbound-emails-controller.ts",
  "actionmailbox:ingresses/postmark/inbound_emails_controller.rb":
    "app/controllers/action-mailbox/ingresses/postmark/inbound-emails-controller.ts",
  "actionmailbox:ingresses/relay/inbound_emails_controller.rb":
    "app/controllers/action-mailbox/ingresses/relay/inbound-emails-controller.ts",
  "actionmailbox:ingresses/sendgrid/inbound_emails_controller.rb":
    "app/controllers/action-mailbox/ingresses/sendgrid/inbound-emails-controller.ts",
  "actionmailbox:action_mailbox/inbound_emails_controller.rb":
    "app/controllers/trails/conductor/action-mailbox/inbound-emails-controller.ts",
  "actionmailbox:action_mailbox/inbound_emails/sources_controller.rb":
    "app/controllers/trails/conductor/action-mailbox/inbound-emails/sources-controller.ts",
  "actionmailbox:action_mailbox/incinerates_controller.rb":
    "app/controllers/trails/conductor/action-mailbox/incinerates-controller.ts",
  "actionmailbox:action_mailbox/reroutes_controller.rb":
    "app/controllers/trails/conductor/action-mailbox/reroutes-controller.ts",
  "actionmailbox:inbound_email.rb": "app/models/action-mailbox/inbound-email.ts",
  "actionmailbox:inbound_email/incineratable.rb":
    "app/models/action-mailbox/inbound-email/incineratable.ts",
  "actionmailbox:inbound_email/incineratable/incineration.rb":
    "app/models/action-mailbox/inbound-email/incineratable/incineration.ts",
  "actionmailbox:inbound_email/message_id.rb":
    "app/models/action-mailbox/inbound-email/message-id.ts",
  "actionmailbox:inbound_email/routable.rb": "app/models/action-mailbox/inbound-email/routable.ts",
  "actionmailbox:record.rb": "app/models/action-mailbox/record.ts",
  "activestorage:analyze_job.rb": "app/jobs/active-storage/analyze-job.ts",
  "activestorage:attachment.rb": "app/models/active-storage/attachment.ts",
  "activestorage:base_controller.rb": "app/controllers/active-storage/base-controller.ts",
  "activestorage:base_job.rb": "app/jobs/active-storage/base-job.ts",
  "activestorage:blob.rb": "app/models/active-storage/blob.ts",
  "activestorage:blob/analyzable.rb": "app/models/active-storage/blob/analyzable.ts",
  "activestorage:blob/identifiable.rb": "app/models/active-storage/blob/identifiable.ts",
  "activestorage:blob/representable.rb": "app/models/active-storage/blob/representable.ts",
  "activestorage:blob/servable.rb": "app/models/active-storage/blob/servable.ts",
  "activestorage:blobs/proxy_controller.rb":
    "app/controllers/active-storage/blobs/proxy-controller.ts",
  "activestorage:blobs/redirect_controller.rb":
    "app/controllers/active-storage/blobs/redirect-controller.ts",
  "activestorage:current.rb": "app/models/active-storage/current.ts",
  "activestorage:direct_uploads_controller.rb":
    "app/controllers/active-storage/direct-uploads-controller.ts",
  "activestorage:disable_session.rb": "app/controllers/concerns/active-storage/disable-session.ts",
  "activestorage:disk_controller.rb": "app/controllers/active-storage/disk-controller.ts",
  "activestorage:file_server.rb": "app/controllers/concerns/active-storage/file-server.ts",
  "activestorage:filename.rb": "app/models/active-storage/filename.ts",
  "activestorage:mirror_job.rb": "app/jobs/active-storage/mirror-job.ts",
  "activestorage:named_variant.rb": "app/models/active-storage/named-variant.ts",
  "activestorage:preview.rb": "app/models/active-storage/preview.ts",
  "activestorage:preview_image_job.rb": "app/jobs/active-storage/preview-image-job.ts",
  "activestorage:purge_job.rb": "app/jobs/active-storage/purge-job.ts",
  "activestorage:record.rb": "app/models/active-storage/record.ts",
  "activestorage:representations/base_controller.rb":
    "app/controllers/active-storage/representations/base-controller.ts",
  "activestorage:representations/proxy_controller.rb":
    "app/controllers/active-storage/representations/proxy-controller.ts",
  "activestorage:representations/redirect_controller.rb":
    "app/controllers/active-storage/representations/redirect-controller.ts",
  "activestorage:set_blob.rb": "app/controllers/concerns/active-storage/set-blob.ts",
  "activestorage:set_current.rb": "app/controllers/concerns/active-storage/set-current.ts",
  "activestorage:streaming.rb": "app/controllers/concerns/active-storage/streaming.ts",
  "activestorage:transform_job.rb": "app/jobs/active-storage/transform-job.ts",
  "activestorage:variant.rb": "app/models/active-storage/variant.ts",
  "activestorage:variant_record.rb": "app/models/active-storage/variant-record.ts",
  "activestorage:variant_with_record.rb": "app/models/active-storage/variant-with-record.ts",
  "activestorage:variation.rb": "app/models/active-storage/variation.ts",
  // Real ports that live under a different file name than the Ruby one, found
  // by triaging the buckets #6414 un-hid (RFC 0072). Without these the members
  // read as missing while the TS file next door defines them.
  "activesupport:core_ext/string/inflections.rb": "inflector.ts",
  // Same reopening shape: this file reopens `class Integer` first, so its
  // bucket owns all of Integer's core_ext surface — `ordinalize`/`ordinal` here
  // plus `multiple_of?` (multiple.rb) and `months`/`years` (time.rb). trails
  // splits those across `inflector.ts` and `duration.ts`, so the barrel is the
  // only file that holds the whole bucket.
  "activesupport:core_ext/integer/inflections.rb": "index.ts",
  // The i18n gem's umbrella file (`lib/i18n.rb`, scanned one level above
  // libPath) is where `I18n::Base` itself is defined, so unlike Rails'
  // umbrella files it owns real surface. trails ports it to `src/i18n.ts`;
  // without this the default rule would expect `../i18n.ts`, outside src.
  "i18n:../i18n.rb": "i18n.ts",
  "msgpack:../msgpack.rb": "msgpack.ts",
  "pg:../pg.rb": "pg.ts",
  "chronic:../chronic.rb": "chronic.ts",
  "et-orbi:../et-orbi.rb": "et-orbi.ts",
  // `interpolate/ruby.rb` reopens `module I18n`, which `backend/cache.rb`
  // defines first — so without an entry here its `interpolate` /
  // `interpolate_hash` are measured against `backend/cache.ts` and, since
  // cache.rb is unported, drop out of accounting entirely.
  "i18n:interpolate/ruby.rb": "interpolate/ruby.ts",
  // `encryption.rb` defines `module Cipher` (encryption.rb:22, `autoload`
  // aside) before `encryption/cipher.rb` reopens it with the whole class-method
  // surface, so all six land in the `encryption.rb` bucket and read as missing.
  "activerecord:encryption/cipher.rb": "encryption/cipher.ts",
  // `GlobalID` is first defined by `fixture_set.rb`'s reopening, so the class's
  // entire surface — every method in `global_id.rb` itself — buckets there.
  "globalid:global_id.rb": "global-id.ts",
  // `validations.rb` opens `Validations::ClassMethods` first, so `validates`,
  // `validates!` and their two private helpers bucket under it. trails keeps
  // all four in the file whose name Rails gives them.
  "activemodel:validations/validates.rb": "validations/validates.ts",
  // Likewise `HelperMethods`, whose first definition Rails puts in
  // `validations/absence.rb`; trails keeps the module in the file whose name
  // Rails gives it, which is what the kebab-case rule already produces.
  "activemodel:validations/helper_methods.rb": "validations/helper-methods.ts",
  // `ARTest` is defined by `config.rb` first; `connection.rb` reopens it for the
  // three connection helpers, which trails ports to `support/connection.ts`.
  "activerecord-test-support:connection.rb": "connection.ts",
  // `Time`, `Date` and `DateTime` are each first reopened by a different
  // core_ext file — `object/blank.rb:186`, `date/acts_like.rb:5` and
  // `date_time/acts_like.rb:6` — so the three `calculations.rb` reopenings
  // (`time/calculations.rb:11`, `date/calculations.rb:10`,
  // `date_time/calculations.rb:5`) contribute 129 methods to buckets named
  // after files that define none of them. Each has its own receiver and its own
  // file at the path the default rule already produces, and the three entries
  // below are what split those buckets off the first reopenings.
  // `ActiveSupport::JSON` is defined by `json/decoding.rb:12` first, so the
  // module's whole singleton surface — `encode`/`dump` from
  // `json/encoding.rb:16-43` included — buckets there. trails splits the two
  // Ruby modules the way Rails documents them: `ActiveSupport::JSON` on
  // `json.ts`, `ActiveSupport::JSON::Encoding` on `json/encoding.ts`.
  "activesupport:json/decoding.rb": "json.ts",
  // The `Time` arm is the reopening of `Time` itself, ported onto trails'
  // `Time` (`packages/date/lib/time.ts`) by the mixin idiom, so it has its own
  // file; the entry splits the bucket off `object/blank.rb` (Time's first
  // reopening).
  "activesupport:core_ext/time/calculations.rb": "core-ext/time/calculations.ts",
  // The `Date` arm widens through `in_time_zone` before delegating to the
  // `Time` arm (`date/calculations.rb:55-87`), so it has its own receiver —
  // `Temporal.PlainDate` — and its own file. The entry is what splits the
  // bucket off `date/acts_like.rb` (Date's first reopening); the path it names
  // is the one the default rule would produce anyway.
  "activesupport:core_ext/date/calculations.rb": "core-ext/date/calculations.ts",
  // The `DateTime` arm answers a DateTime — a civil date at an offset — where
  // the `Time` arm answers an instant, so it has its own receiver
  // (`Temporal.PlainDateTime | Temporal.ZonedDateTime`) and its own file. As
  // with the `Date` entry above, the path it names is the one the default rule
  // would produce anyway; the entry is what splits the bucket off
  // `date_time/acts_like.rb` (DateTime's first reopening).
  "activesupport:core_ext/date_time/calculations.rb": "core-ext/date-time/calculations.ts",
  // The activesupport `core_ext/*` reopenings. Ruby splits one class's extensions
  // across a file per concern and reopens the class in each; the extractor stamps
  // the entity with whichever reopening came first (`object/blank.rb` for String,
  // `object/duplicable.rb` for Hash, …), so every other file's methods are
  // measured against a TS counterpart that defines none of them. trails collapses
  // each class's core_ext surface into one module — `hash-utils.ts`,
  // `string-utils.ts`, `module-ext.ts` — so the mapping is
  // many Ruby files to the one TS file, the same shape as `inflector.ts` above.
  "activesupport:core_ext/hash/keys.rb": "hash-utils.ts",
  "activesupport:core_ext/hash/reverse_merge.rb": "hash-utils.ts",
  "activesupport:core_ext/hash/deep_transform_values.rb": "hash-utils.ts",
  "activesupport:core_ext/object/deep_dup.rb": "hash-utils.ts",
  // `to_query` is defined on Object, Array and Hash by this one file; trails
  // carries all three arms on the hash helpers.
  "activesupport:core_ext/object/to_query.rb": "hash-utils.ts",
  // `json.rb` reopens ~25 classes to define `as_json` on each, but `Object`,
  // `Time`, `Hash` and friends are all first opened by another core_ext file,
  // so their `as_json` buckets there and is measured against a TS counterpart
  // that has none. `Object#as_json`'s landed on `index.ts` — the barrel the
  // misplaced-file cluster picks for `object/acts_like.rb` — where it paired
  // with `TimeWithZone#asJson`. The entry gives json.rb its own bucket, so
  // every arm is measured against the file trails actually ports them to.
  "activesupport:core_ext/object/json.rb": "core-ext/object/json.ts",
  "activesupport:core_ext/string/filters.rb": "string-utils.ts",
  "activesupport:core_ext/string/access.rb": "string-utils.ts",
  "activesupport:core_ext/string/indent.rb": "string-utils.ts",
  "activesupport:core_ext/string/strip.rb": "string-utils.ts",
  "activesupport:core_ext/module/attr_internal.rb": "module-ext.ts",
  "activesupport:core_ext/module/attribute_accessors.rb": "module-ext.ts",
  "activesupport:core_ext/module/introspection.rb": "module-ext.ts",
  "activesupport:core_ext/module/delegation.rb": "module-ext.ts",
  "activesupport:core_ext/module/anonymous.rb": "module-ext.ts",
  // Range keeps Rails' per-concern file layout in trails, so these map by the
  // default rule — but Range's home bucket is `core_ext/range/each.rb`, so the
  // reopening still needs the entry.
  "activesupport:core_ext/range/overlap.rb": "core-ext/range/overlap.ts",
  // The conversions cluster. Each reopening has its own receiver and its own
  // file, at the path the default rule already produces: `Time#to_fs` and
  // `Date#to_fs` are two different Ruby methods and can only both be ported
  // once they no longer share one TS file.
  "activesupport:core_ext/time/conversions.rb": "core-ext/time/conversions.ts",
  "activesupport:core_ext/date/conversions.rb": "core-ext/date/conversions.ts",
  // The DateTime arm reads the receiver's own `offset` and Julian day rather
  // than an instant, so it sits on the DateTime receiver next to
  // `date_time/calculations.rb`'s members, at the path the default rule
  // already produces.
  "activesupport:core_ext/date_time/conversions.rb": "core-ext/date-time/conversions.ts",
  "activesupport:core_ext/time/compatibility.rb": "core-ext/time/compatibility.ts",
  "activesupport:core_ext/date_time/compatibility.rb": "core-ext/date-time/compatibility.ts",
  // `date_time/acts_like.rb:6` is DateTime's FIRST reopening, so the whole
  // `DateTime` bucket — `preserve_timezone` and
  // `utc_to_local_returns_utc_offset_times`, which `DateAndTime::Compatibility`
  // mixes in from `date_and_time/compatibility.rb` — is stamped with this file's
  // name, which defines neither. trails carries that pair on the one
  // `DateAndTime::Compatibility` module, so the bucket is measured there. (The
  // two `acts_like_*?` markers the file really does define are skipped below.)
  "activesupport:core_ext/date_time/acts_like.rb": "core-ext/date-and-time/compatibility.ts",
  "activesupport:core_ext/time/acts_like.rb": "time-ext.ts",
  // The String arm is its own file: `String#to_time` / `#to_date` are
  // `time-ext.ts`'s `Time` names on a different receiver, so pointing the
  // bucket here masked the String ports behind the Time ones.
  "activesupport:core_ext/string/conversions.rb": "core-ext/string/conversions.ts",
  "activesupport:core_ext/string/zones.rb": "core-ext/string/zones.ts",
  "activesupport:core_ext/time/zones.rb": "time-zone-config.ts",
  "activesupport:core_ext/numeric/time.rb": "duration.ts",
  "activesupport:core_ext/integer/time.rb": "duration.ts",
  "activesupport:core_ext/date/blank.rb": "core-ext/object/blank.ts",
  "activesupport:core_ext/date_time/blank.rb": "core-ext/object/blank.ts",
  "activesupport:core_ext/pathname/blank.rb": "core-ext/object/blank.ts",
  // slice.rb's two methods (`slice!`, `extract!`) moved out of the collapsed
  // `hash-utils.ts` onto Rails' own file layout by #6468 / #6499, so the
  // reopening bucket follows them; the path is the one the default rule
  // produces anyway. (`Hash#slice` itself is core Ruby, not this file.)
  "activesupport:core_ext/hash/slice.rb": "core-ext/hash/slice.ts",
  "activesupport:core_ext/hash/except.rb": "hash-utils.ts",
  "activesupport:core_ext/hash/deep_merge.rb": "hash-utils.ts",
  "activesupport:core_ext/string/exclude.rb": "string-utils.ts",
  "activesupport:core_ext/object/with.rb": "core-ext/object/with.ts",
  "activesupport:core_ext/class/subclasses.rb": "module-ext.ts",
  "activesupport:core_ext/module/redefine_method.rb": "class-attribute.ts",
  // `class_attribute` and the `redefine_method` / `redefine_singleton_method`
  // it generates with live in one file here, so the reopening follows
  // redefine_method.rb's entry above rather than claiming its own path.
  "activesupport:core_ext/class/attribute.rb": "class-attribute.ts",
  "activesupport:inflector/transliterate.rb": "transliterate.ts",
  // ARTest's `expand_config` is typed on `NamedConnection` and
  // `ARUNIT_ENTRY_NAMES`, both declared in connection.ts, which already imports
  // from config.ts — porting it to config.ts would CREATE an import cycle.
  "activerecord-test-support:config.rb": "connection.ts",
  "actionview:dependency_tracker/ruby_tracker.rb": "dependency-tracker/tse-tracker.ts",
  "trailties:generators/channel/channel_generator.rb":
    "generators/trails/channel/channel-generator.ts",
  "trailties:generators/job/job_generator.rb": "generators/trails/job/job-generator.ts",
  "trailties:generators/mailer/mailer_generator.rb": "generators/trails/mailer/mailer-generator.ts",
  "trailties:generators/test_unit/channel_generator.rb":
    "generators/test-unit/channel/channel-generator.ts",
};

/** The explicit TS mapping for `rubyFile` in `pkg`, or undefined when unmapped. */
export function rubyFileTsOverride(rubyFile: string, pkg?: string): string | undefined {
  if (pkg === undefined) return undefined;
  const key = `${pkg}:${rubyFile}`;
  return Object.hasOwn(RUBY_FILE_TS_OVERRIDES, key) ? RUBY_FILE_TS_OVERRIDES[key] : undefined;
}

/** Every Ruby file `pkg` maps explicitly, in table order. */
export function overriddenRubyFiles(pkg: string): string[] {
  const prefix = `${pkg}:`;
  return Object.keys(RUBY_FILE_TS_OVERRIDES)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
}

/** True when `rubyFile` has an explicit TS mapping in this package. */
export function hasRubyFileTsOverride(rubyFile: string, pkg?: string): boolean {
  return rubyFileTsOverride(rubyFile, pkg) !== undefined;
}

/**
 * Rails nests each command one directory deep and suffixes the file —
 * `rails/commands/routes/routes_command.rb`,
 * `rails/commands/unused_routes/unused_routes_command.rb` — while trails
 * flattens both onto `commands/<name>.ts`. Only the nested-and-suffixed shape
 * matches, and only when the directory and the file's stem agree, so
 * `commands/rake/rake_command.rb` maps and a stray `commands/foo/bar.rb` does
 * not.
 *
 * Returns undefined for every other path, leaving the kebab-case rule alone.
 */
export function railsCommandFileToTs(rubyFile: string): string | undefined {
  const m = /^commands\/([a-z0-9_]+)\/([a-z0-9_]+)_command\.rb$/.exec(rubyFile);
  if (!m || m[1] !== m[2]) return undefined;
  return `commands/${applyFileTokenRenames(m[1].replace(/_/g, "-"))}.ts`;
}

/**
 * Ruby file path → expected TS file path (kebab-case, .ts extension).
 *
 * Uses `path.posix.*` so the mapping stays cross-platform stable —
 * Ruby source paths are POSIX, the rest of api-compare keys files by
 * POSIX paths, and the default `path.join` would return backslashes
 * on Windows.
 *
 * `overrides: false` answers the file the path itself mirrors, past any
 * `RUBY_FILE_TS_OVERRIDES` entry.
 */
export function rubyFileToTs(rubyFile: string, pkg?: string, overrides = true): string {
  const override = overrides ? rubyFileTsOverride(rubyFile, pkg) : undefined;
  if (override !== undefined) return override;
  const command = railsCommandFileToTs(rubyFile);
  if (command !== undefined) return command;
  const dir = path.posix.dirname(rubyFile);
  const base = path.posix.basename(rubyFile, ".rb");
  const aliasedBase = PATH_SEGMENT_ALIASES[base] ?? base;
  const kebab = aliasedBase.replace(/_/g, "-");
  const tsFile = applyFileTokenRenames(kebab) + ".ts";
  // A gem's umbrella file sits one level above its lib path, so the extractor
  // records it as `../<gem>.rb`; it ports to the package's src root, not to a
  // sibling of the package.
  if (dir === "." || dir === "..") return tsFile;
  const tsDir = dir
    .split("/")
    .map((d) => PATH_SEGMENT_ALIASES[d] ?? d)
    .map((d) => applyFileTokenRenames(d.replace(/_/g, "-")))
    .join("/");
  return path.posix.join(tsDir, tsFile);
}

export const OPERATORS = new Set([
  "[]",
  "[]=",
  "==",
  "===",
  "!=",
  "<=>",
  "<",
  "<=",
  ">",
  ">=",
  "+",
  "-",
  "*",
  "/",
  "%",
  "&",
  "|",
  "^",
  "~",
  "!",
  "!~",
  "=~",
  ">>",
  "<<",
  "~@",
]);

/**
 * Ruby methods parity:api never expects a TS counterpart for, grouped by the
 * reason they're skipped. The grouping is the single source of truth for both
 * the `SKIP` lookup set (below) and the generated conventions doc — keeping the
 * rationale machine-readable means a future skip can't land without a reason,
 * and the doc can't drift from the list.
 */
export interface SkipGroup {
  /** Why every name in this group is skipped. */
  reason: string;
  names: string[];
  /**
   * A TS declaration of these names is *drift*, not a faithful mirror, even
   * when the matched Ruby file defines the method — so extra-surface must keep
   * flagging it (`rubyMethodToTsIgnoringSkip` is not consulted for them).
   *
   * Set on the Ruby-hook groups: `included`/`extended`/`inherited` /
   * `singleton_method_added` have no TS equivalent at all, so a same-named TS
   * method isn't carrying the Rails pattern through — it's a trails invention
   * that the group's `reason` exists to keep OUT of the port. Everything else
   * on SKIP is a method that genuinely exists in Rails and whose skip is about
   * *scoring* (one unportable variant, an ivar-reader shape), so a TS override
   * in the file where Ruby defines it IS the port.
   */
  tsMirrorIsDrift?: true;
}

/**
 * Ruby value-protocol names that translate directly (`inspect`, the dup
 * family, `encode_with` / `init_with`, the explicit conversions), scored per
 * definition wherever {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES} lists the
 * package (RFC 0156). Calls TO them stay unmapped: {@link rubyMethodToTs}
 * without a package still answers `null`.
 */
export const PROTOCOL_DEFINITION_NAMES = [
  "inspect",
  "pretty_print",
  "dup",
  "initialize_copy",
  "initialize_dup",
  "encode_with",
  "init_with",
  "to_a",
  "to_h",
  "to_hash",
];

/**
 * Packages whose {@link PROTOCOL_DEFINITION_NAMES} definitions are scored.
 * Only-grow: a package joins through its own burndown story, once every gate
 * is green with it enrolled, and is never removed to turn a red run green.
 */
export const PROTOCOL_DEFINITION_ENROLLED_PACKAGES: ReadonlySet<string> = new Set<string>([
  "abstractcontroller",
  "actioncontroller",
  "actiondispatch",
  "actionview",
  "activemodel",
  "activerecord",
  "activerecord-test-support",
  "activesupport",
  "arel",
  "bcrypt",
  "did-you-mean",
  "globalid",
  "i18n",
  "mysql2",
  "pg",
  "rack",
  "rack-session",
  "rack-test",
  "ruby-compat",
  "sqlite3",
  "thor",
  "trailties",
]);

/**
 * Packages whose Ruby bodies' CALLS to a {@link PROTOCOL_DEFINITION_NAMES} name
 * are mapped in the call gate ({@link rubyCallToTs}), so a port that drops a
 * `.dup` or an `inspect` is flagged like any other dropped call. The sibling of
 * {@link PROTOCOL_DEFINITION_ENROLLED_PACKAGES}, and only-grow on the same
 * terms: a package joins through its own burndown story once its rows are
 * converged, and is never removed to turn a red run green.
 */
export const PROTOCOL_CALL_ENROLLED_PACKAGES: ReadonlySet<string> = new Set<string>([
  "abstractcontroller",
  "actioncontroller",
  "actiondispatch",
  "actionview",
  "activemodel",
  "activerecord",
  "activerecord-test-support",
  "activesupport",
  "arel",
  "bcrypt",
  "did-you-mean",
  "globalid",
  "i18n",
  "mysql2",
  "pg",
  "rack",
  "rack-session",
  "rack-test",
  "ruby-compat",
  "sqlite3",
  "thor",
  "trailties",
]);

export const SKIP_GROUPS: SkipGroup[] = [
  {
    reason:
      "Ruby core object methods outside `PROTOCOL_DEFINITION_NAMES`: identity " +
      "(`object_id`, `equal?`, `class`), reflection (`instance_of?`, " +
      "`instance_variable_get` / `instance_variable_set` / `instance_variables`), " +
      "dispatch (`tap`, " +
      "`yield_self`), numeric coercion (`to_i`, `to_f`, `to_r`, `to_c`), and " +
      "`clone`.",
    names: [
      "clone",
      "object_id",
      "class",
      "tap",
      "yield_self",
      "instance_of?",
      "equal?",
      "instance_variable_get",
      "instance_variable_set",
      "instance_variables",
      "to_i",
      "to_f",
      "to_r",
      "to_c",
    ],
  },
  {
    reason:
      "PERMANENT — dispatch by name and visibility reflection. trails has no runtime " +
      "visibility, so `send` / `public_send` dispatch alike and the `*_methods` / " +
      '`*_method_defined?` readers have no fact to report (CLAUDE.md § "Method ' +
      'visibility is compile-time only"). A dispatch with a literal name is spelled ' +
      'as the direct member call (CLAUDE.md § "A dispatch by name is spelled directly").',
    names: [
      "send",
      "public_send",
      "public_method_defined?",
      "private_method_defined?",
      "protected_method_defined?",
      "public_methods",
      "private_methods",
      "protected_methods",
      "public_instance_methods",
      "public_instance_method",
    ],
  },
  {
    reason:
      "Scored per definition in `PROTOCOL_DEFINITION_ENROLLED_PACKAGES`, and " +
      "skipped elsewhere only until that package's burndown story enrolls it " +
      "(RFC 0156): these translate directly, so a Ruby file defining one " +
      "expects it in the mirroring TS file.",
    names: PROTOCOL_DEFINITION_NAMES,
  },
  {
    reason:
      "PERMANENT for scoring by name — JS spells `is_a?` as `instanceof`, customised by " +
      "`static [Symbol.hasInstance]` on the class tested AGAINST, so " +
      "`TimeWithZone#is_a?(Time)` ports as a hook on `Time`. A same-named `isA` is " +
      'judged against its Rails body per class (CLAUDE.md § "Ruby protocol methods ' +
      'with a different JS mechanism").',
    names: ["is_a?", "kind_of?"],
  },
  {
    reason:
      "Decided per class — the JS mechanism is a `Proxy` trap, or typed forwarders, and " +
      "`respond_to?` is `rbObjRespondTo`, a function; `in` sees no name a " +
      '`respond_to_missing?` answers (CLAUDE.md § "Ruby protocol methods with a ' +
      'different JS mechanism", which lists every Rails definer).',
    names: ["method_missing", "respond_to_missing?", "respond_to?"],
  },
  {
    reason: "Ruby module lifecycle hooks — no TypeScript equivalent.",
    names: ["extended", "included", "inherited", "append_features", "prepend_features"],
    tsMirrorIsDrift: true,
  },
  {
    reason: "Ruby object hooks — no TypeScript equivalent.",
    names: ["singleton_method_added"],
    tsMirrorIsDrift: true,
  },
  {
    reason:
      "Ruby constant-resolution hook — the VM calls it when a constant name " +
      "misses. JS resolves nothing at runtime by name, so there is no slot " +
      "for it.",
    names: ["const_missing"],
    tsMirrorIsDrift: true,
  },
  {
    reason:
      'CheckPending helpers — depend on Rails.root, system("bin/rails ..."), and ' +
      "the ActiveRecord::Tasks infrastructure that has no JS equivalent.",
    names: ["any_schema_needs_update?", "db_configs_in_current_env", "load_schema!"],
  },
];

export const SKIP = new Set<string>(SKIP_GROUPS.flatMap((g) => g.names));

/** {@link SkipGroup.tsMirrorIsDrift} names, flattened. */
export const SKIP_TS_MIRROR_IS_DRIFT = new Set<string>(
  SKIP_GROUPS.filter((g) => g.tsMirrorIsDrift).flatMap((g) => g.names),
);

/**
 * Like {@link SkipGroup}, but the skip applies *only* within the listed Ruby
 * source files (path relative to the package lib root, as emitted by the
 * comparison) — never globally. Use this when a Ruby method name has a real TS
 * surface in some files but legitimately no counterpart in others, so a global
 * {@link SKIP} entry would silence a genuine gap elsewhere.
 */
export interface ScopedSkipGroup {
  reason: string;
  names: string[];
  rubyFiles: string[];
  /**
   * The TS spelling that IS the faithful port of these names inside
   * `rubyFiles`, when there is one but it isn't the spelling
   * {@link rubyMethodToTs} produces. Set it when the skip is about the *mapped
   * site* being unavailable rather than the method being unported: extra-surface
   * then treats a declaration of this name in those files as allowed rather than
   * novel, exactly as {@link SKIP} names are mirrored file-scoped.
   *
   * Leave unset for a genuinely-absent surface — then a TS declaration of the
   * name stays flagged.
   *
   * An array names a port spread over several TS declarations — a Ruby
   * `attr_reader` + `name=` pair ported as a `getX`/`setX` accessor pair. The
   * method comparison credits the Ruby name only when ALL of them are declared, and
   * extra-surface allows every one of them.
   */
  tsMirrorName?: string | string[];
  /**
   * The packages whose `rubyFiles` the skip names, when a bare file path is
   * not unique across packages: activemodel's `api.rb` and actioncontroller's
   * `api.rb` are two files. Unset, the skip applies in every package.
   */
  packages?: string[];
}

const PG_UNPORTED_REASON =
  'not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.';

const PG_LIBRARY_VERSION_REASON =
  '`PG.library_version` is `PQlibVersion()` and node-pg links no libpq (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.';

const NOKOGIRI_NOT_CALLED_REASON =
  'not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.';

const ADDRESSABLE_NOT_CALLED_REASON =
  "not called by trails (RFC 0262: addressable is ported to what geared_pagination calls).";

export const SCOPED_SKIP_GROUPS: ScopedSkipGroup[] = [
  {
    reason: ADDRESSABLE_NOT_CALLED_REASON,
    names: [
      "freeze",
      "hostname",
      "hostname=",
      "tld",
      "tld=",
      "domain",
      "origin",
      "origin=",
      "inferred_port",
      "default_port",
      "basename",
      "extname",
      "request_uri",
      "request_uri=",
      "relative?",
      "absolute?",
      "join",
      "join!",
      "merge",
      "merge!",
      "route_from",
      "route_to",
      "normalize",
      "normalize!",
      "display_uri",
      "eql?",
      "omit",
      "omit!",
      "empty?",
      "replace_self",
      "relative_path_from",
      "force_utf8_encoding_if_needed",
      "initialize_clone",
      "prepare_to_freeze",
      "heuristic_parse",
      "convert_path",
      "join",
      "escape_component",
      "unescape",
      "unescape_component",
      "encode",
      "escape",
      "normalized_encode",
      "form_encode",
      "form_unencode",
      "normalize_path",
      "query_pair",
      "encode_relative_colons",
    ],
    rubyFiles: ["uri.rb"],
    packages: ["addressable"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["scan_str", "load_file", "scan_file"],
    rubyFiles: ["css/tokenizer.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["meta_encoding", "meta_encoding="],
    rubyFiles: ["html4/document.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["block?"],
    rubyFiles: ["html4/element_description.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: [
      "implied_start_tag?",
      "implied_end_tag?",
      "save_end_tag?",
      "deprecated?",
      "default_sub_element",
      "optional_attributes",
      "deprecated_attributes",
      "required_attributes",
      "name",
      "name=",
      "startTag",
      "startTag=",
      "endTag",
      "endTag=",
      "saveEndTag",
      "saveEndTag=",
      "empty",
      "empty=",
      "depr",
      "depr=",
      "dtd",
      "dtd=",
      "isinline",
      "isinline=",
      "desc",
      "desc=",
      "subelts",
      "subelts=",
      "defaultsubelt",
      "defaultsubelt=",
      "attrs_opt",
      "attrs_opt=",
      "attrs_depr",
      "attrs_depr=",
      "attrs_req",
      "attrs_req=",
      "initialize",
    ],
    rubyFiles: ["html4/element_description_defaults.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["encoding_found"],
    rubyFiles: ["html4/encoding_reader.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["finish"],
    rubyFiles: ["html4/sax/push_parser.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["HTML5"],
    rubyFiles: ["html5.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["libxml2_using_system?"],
    rubyFiles: ["version/info.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["Reader"],
    rubyFiles: ["xml.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["deconstruct_keys"],
    rubyFiles: ["xml/attr.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: [
      "namespace_inheritance",
      "namespace_inheritance=",
      "create_comment",
      "collect_namespaces",
      "validate",
      "slop!",
      "deconstruct_keys",
    ],
    rubyFiles: ["xml/document.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["html5_dtd?"],
    rubyFiles: ["xml/dtd.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: [
      "decorate!",
      "swap",
      "default_namespace=",
      "previous",
      "previous=",
      "add_namespace",
      "classes",
      "add_class",
      "append_class",
      "remove_class",
      "kwattr_values",
      "kwattr_add",
      "kwattr_append",
      "kwattr_remove",
      "has_attribute?",
      "read_only?",
      "elem?",
      "css_path",
      "write_html_to",
      "write_xhtml_to",
      "write_xml_to",
      "deconstruct_keys",
      "keywordify",
      "write_format_to",
      "related_class",
    ],
    rubyFiles: ["xml/node.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["add_class", "append_class", "remove_class", "remove_attr"],
    rubyFiles: ["xml/node_set.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: [
      "xmldecl",
      "start_element_namespace",
      "end_element_namespace",
      "comment",
      "processing_instruction",
    ],
    rubyFiles: ["xml/sax/document.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: [
      "parse_file",
      "related_class",
      "localname",
      "localname=",
      "prefix",
      "prefix=",
      "uri",
      "uri=",
      "value",
      "value=",
    ],
    rubyFiles: ["xml/sax/parser.rb"],
    packages: ["nokogiri"],
  },
  {
    reason: NOKOGIRI_NOT_CALLED_REASON,
    names: ["str2", "str3", "int1"],
    rubyFiles: ["xml/syntax_error.rb"],
    packages: ["nokogiri"],
  },
  {
    reason:
      'PERMANENT: the non-MRI `WeakSet` arm (`RUBY_ENGINE != "ruby"`, descendants_tracker.rb:27-53); trails ports the MRI arm, a `WeakSet < ObjectSpace::WeakMap`.',
    names: ["initialize", "include?"],
    rubyFiles: ["descendants_tracker.rb"],
    packages: ["activesupport"],
  },
  {
    reason:
      "PERMANENT: `require_rexml` (xml_mini/rexml.rb:41-46) loads the rexml gem on first parse; trails' REXML port is a static ES import, so `defined?(REXML::Document)` always holds and there is nothing to load.",
    names: ["require_rexml"],
    rubyFiles: ["xml_mini/rexml.rb"],
    packages: ["activesupport"],
  },
  {
    reason: "not called by activerecord",
    names: ["query_info", "info"],
    rubyFiles: ["client.rb"],
    packages: ["mysql2"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: [
      "version_string",
      "make_shareable",
      "warn",
      "require_bigdecimal_without_warning",
      "init_openssl",
      "init_ssl",
      "isthreadsafe",
    ],
    rubyFiles: ["../pg.rb", "pg.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: [
      "quote_connstr",
      "connect_hash_to_string",
      "parse_connect_args",
      "copy_data",
      "transaction",
      "conndefaults",
      "conninfo_hash",
      "ssl_attributes",
      "check_socket",
      "get_result",
      "get_copy_data",
      "setnonblocking",
      "isnonblocking",
      "put_copy_data",
      "put_copy_end",
      "encrypt_password",
      "new",
      "ping",
      "async_send_api=",
      "async_api=",
      "async_get_result",
      "async_get_copy_data",
      "async_setnonblocking",
      "async_isnonblocking",
      "nonblocking?",
      "async_put_copy_data",
      "async_put_copy_end",
      "async_encrypt_password",
      "async_reset",
      "async_cancel",
      "isthreadsafe",
      "async_connect",
      "connect",
      "open",
      "setdb",
      "setdblogin",
      "async_ping",
      "async_describe_portal",
      "async_describe_prepared",
      "async_exec_params",
      "async_exec_prepared",
      "async_flush",
      "async_get_last_result",
      "async_prepare",
      "async_query",
      "async_set_client_encoding",
      "backend_key",
      "backend_pid",
      "connect_poll",
      "connect_start",
      "connection_needs_password",
      "connection_used_password",
      "conninfo",
      "conninfo_parse",
      "consume_input",
      "db",
      "decoder_for_get_copy_data",
      "decoder_for_get_copy_data=",
      "describe_portal",
      "describe_prepared",
      "discard_results",
      "encoder_for_put_copy_data",
      "encoder_for_put_copy_data=",
      "enter_pipeline_mode",
      "error_message",
      "escape_literal",
      "exit_pipeline_mode",
      "external_encoding",
      "field_name_type",
      "field_name_type=",
      "flush",
      "flush_data=",
      "get_client_encoding",
      "getssl",
      "host",
      "hostaddr",
      "internal_encoding",
      "internal_encoding=",
      "is_busy",
      "lo_close",
      "lo_creat",
      "lo_create",
      "lo_export",
      "lo_import",
      "lo_lseek",
      "lo_open",
      "lo_read",
      "lo_seek",
      "lo_tell",
      "lo_truncate",
      "lo_unlink",
      "lo_write",
      "loclose",
      "locreat",
      "locreate",
      "loexport",
      "loimport",
      "lolseek",
      "loopen",
      "loread",
      "loseek",
      "lotell",
      "lotruncate",
      "lounlink",
      "lowrite",
      "make_empty_pgresult",
      "notifies_wait",
      "options",
      "parameter_status",
      "pass",
      "pipeline_status",
      "pipeline_sync",
      "port",
      "protocol_version",
      "reset_poll",
      "reset_start",
      "reset_start2",
      "send_describe_portal",
      "send_describe_prepared",
      "send_flush_request",
      "send_prepare",
      "send_query_params",
      "send_query_prepared",
      "set_default_encoding",
      "set_error_context_visibility",
      "set_error_verbosity",
      "set_notice_processor",
      "set_single_row_mode",
      "socket",
      "ssl_attribute",
      "ssl_attribute_names",
      "ssl_in_use?",
      "sync_cancel",
      "sync_connect",
      "sync_describe_portal",
      "sync_describe_prepared",
      "sync_encrypt_password",
      "sync_exec",
      "sync_exec_params",
      "sync_exec_prepared",
      "sync_flush",
      "sync_get_copy_data",
      "sync_get_last_result",
      "sync_get_result",
      "sync_isnonblocking",
      "sync_ping",
      "sync_prepare",
      "sync_put_copy_data",
      "sync_put_copy_end",
      "sync_reset",
      "sync_set_client_encoding",
      "sync_setnonblocking",
      "trace",
      "tty",
      "untrace",
      "user",
    ],
    rubyFiles: ["connection.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: [
      "field_names_as",
      "autoclear?",
      "binary_tuples",
      "check",
      "check_result",
      "cleared?",
      "cmd_status",
      "cmdtuples",
      "column_values",
      "each_row",
      "error_message",
      "fformat",
      "field_name_type",
      "field_name_type=",
      "field_values",
      "fname",
      "fnumber",
      "freeze",
      "fsize",
      "getisnull",
      "getlength",
      "nfields",
      "nparams",
      "num_fields",
      "num_tuples",
      "oid_value",
      "paramtype",
      "res_status",
      "result_error_message",
      "result_status",
      "result_verbose_error_message",
      "stream_each",
      "stream_each_row",
      "stream_each_tuple",
      "tuple",
      "tuple_values",
      "verbose_error_message",
    ],
    rubyFiles: ["result.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: [
      "==",
      "marshal_dump",
      "marshal_load",
      "inspect_short",
      "null_string",
      "null_string=",
      "type_map",
      "type_map=",
    ],
    rubyFiles: ["coder.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: ["decode"],
    rubyFiles: [
      "text_decoder/copy_row.rb",
      "text_decoder/from_base64.rb",
      "text_decoder/identifier.rb",
      "text_decoder/record.rb",
      "text_decoder/string.rb",
    ],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: ["encode"],
    rubyFiles: [
      "text_encoder/bytea.rb",
      "text_encoder/copy_row.rb",
      "text_encoder/float.rb",
      "text_encoder/identifier.rb",
      "text_encoder/quoted_literal.rb",
      "text_encoder/record.rb",
      "text_encoder/string.rb",
      "text_encoder/to_base64.rb",
    ],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: ["coders"],
    rubyFiles: ["type_map_by_class.rb", "type_map_by_mri_type.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: [
      "build_column_map",
      "coders",
      "max_rows_for_online_lookup",
      "max_rows_for_online_lookup=",
      "rm_coder",
    ],
    rubyFiles: ["type_map_by_oid.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_UNPORTED_REASON,
    names: [
      "fit_to_copy_get",
      "fit_to_query",
      "fit_to_result",
      "typecast_copy_get",
      "typecast_query_param",
      "typecast_result_value",
    ],
    rubyFiles: ["type_map_in_ruby.rb"],
    packages: ["pg"],
  },
  {
    reason: PG_LIBRARY_VERSION_REASON,
    names: ["library_version"],
    rubyFiles: ["pg.rb", "../pg.rb"],
    packages: ["pg"],
  },
  {
    reason:
      "`ViteRuby::Commands#legacy_yarn_version?` (vite_ruby/lib/vite_ruby/commands.rb:44-46) and its " +
      "`YARN_PRODUCTION` arm (lib/tasks/vite.rake:92-94) are not ported: trails apps use pnpm, never yarn " +
      '(CLAUDE.md, "importmap-rails and propshaft are out of scope"). PERMANENT.',
    names: ["legacy_yarn_version?"],
    rubyFiles: ["commands.rb"],
    packages: ["vite-assets"],
  },
  {
    reason:
      "Zeitwerk's `Module#autoload` and `Kernel#require` decorations are not ported: JS has no " +
      "hook on an unresolved identifier and no synchronous `import()` (CLAUDE.md, " +
      '"`Module#autoload` is a build step"). PERMANENT.',
    names: ["require", "const_added"],
    rubyFiles: ["core_ext/kernel.rb", "core_ext/module.rb"],
    packages: ["zeitwerk"],
  },
  {
    reason:
      "`Loader.for_gem`, `for_gem_extension` and `Registry.loader_for_gem` are not ported: trails " +
      "has no Ruby packaging concept, and `Registry.loaderForPackage` reads a `package.json` " +
      '(RFC 0213 § "Non-goals", owner decision on trails#9619). PERMANENT.',
    names: ["for_gem", "for_gem_extension", "loader_for_gem", "gem_loaders_by_root_file"],
    rubyFiles: ["loader.rb", "registry.rb"],
    packages: ["zeitwerk"],
  },
  {
    reason:
      "`Testing::Isolation::Forking#run_in_isolation` is not ported: Ruby's `fork` has no Node " +
      'counterpart (CLAUDE.md, "Runtime facts Node does not expose"), so only the Subprocess ' +
      "arm's `runInIsolation` exists. PERMANENT.",
    names: ["run_in_isolation"],
    rubyFiles: ["isolation.rb"],
    packages: ["activesupport"],
    tsMirrorName: "runInIsolation",
  },
  {
    reason:
      "tasks RFC 0204-actionmailer-and-mail-port, Transport edges: the socket is " +
      "nodemailer's `SMTPConnection`, so Net::SMTP's socket setup members are not ported. " +
      "PERMANENT.",
    names: ["tcp_socket", "ssl_socket", "new_internet_message_io"],
    rubyFiles: [
      "smtp.rb",
      "authenticator.rb",
      "auth_plain.rb",
      "auth_login.rb",
      "auth_cram_md5.rb",
      "auth_xoauth2.rb",
    ],
    packages: ["net-smtp"],
  },
  {
    reason:
      "Rake's `ThreadPool#__queue__` is a test-only reader, and cpu_counter.rb's " +
      "`unless method_defined?(:count)` fallback is kept from loading by " +
      "`Etc.nprocessors`. PERMANENT.",
    names: [
      "initialize",
      "__queue__",
      "count_via_java_runtime",
      "count_via_win32",
      "count_via_cpuinfo",
      "count_via_sysctl",
      "run",
      "resolve_command",
      "look_for_command",
      "in_path_command",
    ],
    rubyFiles: ["thread_pool.rb", "promise.rb", "cpu_counter.rb"],
    packages: ["rake"],
  },
  {
    reason:
      "`Integer#xchr` and `String#to_xs` (builder xchar.rb:161-198) are the " +
      "`else` arm of `if String.method_defined?(:encode)` (:97), a Ruby 1.8 " +
      "fallback that no Ruby since 1.9 loads. Scoped to builder's xchar.rb.",
    names: ["xchr", "to_xs"],
    rubyFiles: ["xchar.rb"],
    packages: ["builder"],
  },
  {
    reason:
      "`Correctable#to_s` and `original_message`'s `SKIP_TO_S_FOR_SUPER_LOOKUP` walk " +
      "(did_you_mean core_ext/name_error.rb:26-46) are the `else` arm of " +
      "`if Exception.method_defined?(:detailed_message)` (:3), a pre-3.2 Ruby fallback; " +
      "ruby-compat's `Exception` defines `detailedMessage`. Scoped to name_error.rb.",
    names: ["to_s"],
    rubyFiles: ["core_ext/name_error.rb"],
    packages: ["did-you-mean"],
  },
  {
    reason:
      "Node's event loop stands in for Action Cable's `NIO::Selector` and its " +
      "thread (CLAUDE.md, \"Node's event loop stands in for Action Cable's nio4r " +
      'selector"). `spawn`, `run` and `wakeup` own and interrupt the selector ' +
      "thread (stream_event_loop.rb:62-133).",
    names: ["spawn", "run", "wakeup"],
    rubyFiles: ["connection/stream_event_loop.rb"],
    packages: ["actioncable"],
  },
  {
    reason:
      "redis.rb:212-252 switches on the redis-rb version. trails ports the redis-rb 5 " +
      "arm (`extract_subscribed_client(conn)` answers `conn`), which matches ioredis: " +
      "it subscribes on the connection itself and has no inner raw client to write to. " +
      "The redis-rb 4 arm's `SubscribedClient#send_command` writes to `conn._client`, so it has no counterpart.",
    names: ["send_command"],
    rubyFiles: ["subscription_adapter/redis.rb"],
    packages: ["actioncable"],
  },
  {
    reason:
      "`Thor::Runner` (`runner.rb`, the `thor` executable that installs and runs " +
      "Thorfiles) is not ported, and these `Thor::Util` members exist only for it: " +
      "`namespaces_in_content` and `load_thorfile` evaluate a Thorfile inside " +
      "`Thor::Sandbox` (util.rb:58-70, :153-166), and `user_home`, `thor_root`, " +
      "`thor_root_glob` and `globs_for` (util.rb:168-216) locate the Thorfiles " +
      "installed under `~/.thor`. railties never reaches them. Scoped to thor's " +
      "util.rb.",
    names: [
      "namespaces_in_content",
      "load_thorfile",
      "user_home",
      "thor_root",
      "thor_root_glob",
      "globs_for",
    ],
    rubyFiles: ["util.rb"],
  },
  {
    reason:
      "`Thor::Util.escape_html` (util.rb:280-282) is `CGI.escapeHTML`, called " +
      "only by `Thor::Shell::HTML`, which is not ported: there is no terminal " +
      "rendering HTML. Scoped to thor's util.rb.",
    names: ["escape_html"],
    rubyFiles: ["util.rb"],
  },
  {
    reason:
      "`Thor::Base.subclass_files` (base.rb:137-139) groups subclasses by the " +
      "`caller` file that defined them (`register_klass_file`, base.rb:144-150), " +
      "and its only reader is `Thor::Runner`, which is not ported. Scoped to " +
      "thor's base.rb.",
    names: ["subclass_files"],
    rubyFiles: ["base.rb"],
  },
  {
    reason:
      "The GC and allocation counters on Notifications::Event " +
      "(notifications/instrumenter.rb:174-186, :213-227): `gc_time` and " +
      "`allocations` are differences of `now_gc` / `now_allocations`, which read " +
      "`GC.total_time` and `GC.stat(:total_allocated_objects)`. A JS engine " +
      "exposes neither — there is no counter to read without a `node:*` import " +
      "the trails packages are forbidden — and a port returning a constant would " +
      "report `0` allocations and `0` GC time for every event, i.e. read as " +
      "measured when nothing was measured. Scoped to " +
      "notifications/instrumenter.rb so the names stay expected anywhere a real " +
      "counter is ported.",
    names: ["gc_time", "allocations", "now_gc", "now_allocations"],
    rubyFiles: ["notifications/instrumenter.rb"],
  },
  {
    reason:
      "ActiveSupport::Autoload plumbing that `NumberHelper` gets from " +
      "`extend ActiveSupport::Autoload` (number_helper.rb:8-19): `autoload`, " +
      "`autoload_under`, `autoload_at`, `eager_autoload` and `eager_load!` " +
      "register a constant name against a file for Zeitwerk to resolve on first " +
      "reference, and `eager_load!` forces the whole set in production. ESM has " +
      "no autoload — every converter module is a static `import` at the top of " +
      "number-helper.ts, resolved before the module body runs — so there is " +
      "nothing to register and nothing to force. Scoped to number_helper.rb so " +
      "the names stay expected on the ported surface, " +
      "dependencies/autoload.rb.",
    names: ["autoload", "autoload_under", "autoload_at", "eager_autoload", "eager_load!"],
    rubyFiles: ["number_helper.rb"],
  },
  {
    reason:
      "Ruby's Marshal hooks on TimeWithZone (time_with_zone.rb:529-535): " +
      "`marshal_dump` answers the `[utc, time_zone.name, time]` triple " +
      "`Marshal.dump` writes and `marshal_load` rebuilds the receiver from it. " +
      "JS has no Marshal — no core serializer that consults a per-class hook — " +
      "so neither has a caller to answer, and a hand-rolled pair would be a " +
      "trails invention rather than a port. Scoped to time_with_zone.rb.",
    names: ["marshal_dump", "marshal_load"],
    rubyFiles: ["time_with_zone.rb"],
  },
  {
    reason:
      "The `*_without_*` halves of Rails' alias_method chains around Ruby's " +
      "Time operators `+`/`-`/`<=>`/`eql?` (time/calculations.rb:304-355). " +
      "Each aliases the core-Ruby operator, which in trails IS " +
      "`@blazetrails/date`'s own `Time#plus`/`#minus`/`#compare`/`#eql`, so " +
      "it has nothing of its own to name. `at_without_coercion` (:59) is the " +
      "same case for core `Time.at`. The `*_with_*` halves are NOT skipped — " +
      "they are ported onto `Time` in core-ext/time/calculations.ts. Scoped " +
      "to time/calculations.rb.",
    names: [
      "plus_without_duration",
      "minus_without_duration",
      "minus_without_coercion",
      "compare_without_coercion",
      "eql_without_coercion",
      "at_without_coercion",
    ],
    rubyFiles: ["core_ext/time/calculations.rb"],
  },
  {
    reason:
      "Ruby method-(re)definition machinery: `silence_redefinition_of_method` " +
      "exists to suppress MRI's method-redefined warning, `redefine_singleton_method` " +
      "wraps `define_singleton_method` in that suppression, and `method_visibility` " +
      "reports the public/protected/private state MRI stores per method " +
      "(core_ext/module/redefine_method.rb:5-22). JS has no redefinition warning " +
      "to silence — reassigning a prototype property is silent — and no runtime " +
      "visibility state to query, so all three collapse to a plain assignment " +
      "the port already does inline at every call site.",
    names: ["silence_redefinition_of_method", "redefine_singleton_method", "method_visibility"],
    rubyFiles: ["core_ext/module/redefine_method.rb"],
  },
  {
    reason:
      "Ruby module-body metaprogramming DSL. `alias_attribute` " +
      "(core_ext/module/aliasing.rb) defines reader/writer/predicate methods by " +
      "`module_eval`ing generated source, which needs runtime source evaluation " +
      "that does not exist in TypeScript. (ActiveRecord's own `alias_attribute` is " +
      "a separate method on ActiveRecord::Base and is ported there.)",
    names: ["alias_attribute"],
    rubyFiles: ["core_ext/module/aliasing.rb"],
  },
  {
    reason:
      "`attr_internal_define` (core_ext/module/attr_internal.rb:26-31) is the " +
      "shared `define_method` back end for `attr_internal_reader`/`_writer`, and " +
      "`attr_internal_naming_format` is the `attr_accessor`-generated pair for the " +
      "`@_%s` template it interpolates. trails' `attrInternal*` helpers assign the " +
      "underlying property directly rather than generating methods from a name " +
      "template, so there is no format string to expose and no define_method " +
      "back end to name.",
    names: ["attr_internal_define"],
    rubyFiles: ["core_ext/module/attr_internal.rb"],
  },
  {
    reason:
      "`attr_internal_naming_format` is a `class << self` `attr_reader` beside a " +
      "hand-written `attr_internal_naming_format=` (core_ext/module/attr_internal.rb:22-35). " +
      "A module-level binding has no accessor syntax in TS, so the pair is " +
      "ported as `getAttrInternalNamingFormat`/`setAttrInternalNamingFormat` " +
      "(module-ext.ts).",
    names: ["attr_internal_naming_format"],
    rubyFiles: ["core_ext/module/attr_internal.rb"],
    tsMirrorName: ["getAttrInternalNamingFormat", "setAttrInternalNamingFormat"],
  },
  {
    reason:
      "`String#squish!` and `String#remove!` (core_ext/string/filters.rb:21-25,40-46) " +
      "mutate the receiver via `gsub!`/`strip!`. A JS string is an immutable " +
      "primitive — there is no receiver to mutate and no way to hand the caller " +
      "back a changed one — so the bang forms cannot exist; `squish` and `remove` " +
      "are the whole surface.",
    names: ["squish!", "remove!"],
    rubyFiles: ["core_ext/string/filters.rb"],
  },
  {
    reason:
      "ActiveSupport::Duration#+@ (`def +@; self; end`, duration.rb:326) is " +
      "Ruby's unary-plus operator returning self. TS has no syntax that " +
      "dispatches to a named method for `+duration` — the unary `+` coerces " +
      "through `valueOf()` to a number — so a ported `identity()` method would " +
      "be inert dead code no caller can reach (unlike `-@` → `negate`, which is " +
      "called from `minus()` via `other.negate()`). Date::Infinity#+@ " +
      "(`def +@() self.class.new(+d) end`, date's lib/date.rb:33) is the same " +
      "operator in the same situation, and nothing in date.rb calls it by name. " +
      "Scoped to duration.rb and date.rb so it can't silence a genuine `+@` gap " +
      "elsewhere.",
    names: ["+@"],
    rubyFiles: ["duration.rb", "date.rb"],
  },
  {
    reason:
      "`config` / `config_file` / `read_config` are the memoized read of " +
      "test/config.yml; trails ships no config.yml — the `connections:` hash " +
      "is expressed directly as the CONNECTIONS table in " +
      "packages/activerecord/test/support/connection.ts and the sub-setting " +
      "readers in config.ts — so there is no file to locate, copy from " +
      "config.example.yml, or parse. Scoped to config.rb, the only Ruby file " +
      "in the tree that defines these names. `expand_config` is NOT skipped: " +
      "it is ported at connection.ts and pairs there now that the " +
      "reopened-module bucketing is fixed.",
    names: ["config", "config_file", "read_config"],
    rubyFiles: ["config.rb"],
  },
  {
    reason:
      "`ActiveModel::API#initialize` (api.rb:78-81) is an `initialize` on a " +
      "Concern, so in Ruby it joins the *host's* constructor chain via `super` " +
      "when a class does `include ActiveModel::API`. TypeScript has no " +
      "expression for that: `include()` " +
      "(packages/ruby-compat/lib/include.ts) copies prototype members and " +
      "cannot install a constructor, so the port keeps the Rails name as an " +
      "exported `initialize` function that each including class calls from its " +
      "own constructor (model.ts). There is no TS `constructor` at the mapped " +
      "site for the comparison to find — the same shape " +
      "`ActiveSupport::Messages::Rotator#initialize` above already carries. " +
      "Scoped to api.rb so a real class's `initialize` is still expected to " +
      "map to a `constructor`.",
    names: ["initialize"],
    rubyFiles: ["api.rb"],
    packages: ["activemodel"],
    tsMirrorName: "initialize",
  },
  {
    reason:
      "`Thor::Option#initialize` (parser/option.rb:7-16) assigns " +
      "`@check_default_type` and `@repeatable` and only then calls `super`, and " +
      "`Thor::Argument#initialize` (parser/argument.rb:8-26) ends in `validate!`, " +
      "whose `Option` override reads both ivars (option.rb:126-158). A JS " +
      "constructor cannot touch `this` before `super()` returns, so the port " +
      "keeps the Ruby name as an `initialize` method `Argument`'s constructor " +
      "delegates to and `Option` overrides, calling `super.initialize` where " +
      "Ruby calls `super` — the same shape `ActiveRecord::Fixture#initialize` " +
      "above already carries. Scoped to thor's parser/argument.rb and " +
      "parser/option.rb so a real class's `initialize` is still expected to map " +
      "to a `constructor`.",
    names: ["initialize"],
    rubyFiles: ["parser/argument.rb", "parser/option.rb"],
    tsMirrorName: "initialize",
  },
  {
    reason:
      'PERMANENT: trailties CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)": ' +
      "Puma (`web_server_gemfile_entry`), propshaft (`asset_pipeline_gemfile_entry`), jbuilder " +
      "(`jbuilder_gemfile_entry`) and `bundle lock --add-platform` (`add_bundler_platforms`) " +
      "are rows that section marks not ported.",
    names: [
      "web_server_gemfile_entry",
      "asset_pipeline_gemfile_entry",
      "jbuilder_gemfile_entry",
      "add_bundler_platforms",
    ],
    rubyFiles: ["generators/app_base.rb"],
    packages: ["trailties"],
  },
  {
    reason:
      "PERMANENT: `ensure_fiber_workers_have_required_dependency` " +
      "(configuration.rb:136-143) only `require`s the `async` gem, which trails " +
      "inlines into FiberPool (packages/solid-queue/CLAUDE.md, " +
      '"`FiberPool` inlines the `async` gem").',
    names: ["ensure_fiber_workers_have_required_dependency"],
    rubyFiles: ["configuration.rb"],
    packages: ["solid-queue"],
  },
  {
    reason:
      "PERMANENT: Interruptible's self-pipe (processes/interruptible.rb:5-8,17,34-38) " +
      "wakes a sleeping process through `IO.pipe`; a Node process has one thread, " +
      "so `interrupt` / `interruptible_sleep` wake through a ruby-compat `Queue`.",
    names: ["self_pipe", "create_self_pipe"],
    rubyFiles: ["processes/interruptible.rb"],
    packages: ["solid-queue"],
  },
  {
    reason:
      "PERMANENT: Ruby-engine facts with no Node analogue. `jruby?` " +
      "(generators/app_base.rb:747-749) is `defined?(JRUBY_VERSION)`, and " +
      "`version_manager_ruby_version` (:751-761) fills only `ruby-version.tt` " +
      "from rbenv, rvm and `RUBY_ENGINE`; a trails app runs on Node and writes " +
      "no `.ruby-version`.",
    names: ["jruby?", "version_manager_ruby_version"],
    rubyFiles: ["generators/app_base.rb"],
    packages: ["trailties"],
  },
  {
    reason:
      "PERMANENT: `ParserExtractor` ports its `if defined?(Prism)` arm " +
      "(source_annotation_extractor.rb:25-33) over the TypeScript scanner; " +
      "`Parser < Ripper` with `comments` / `on_comment` (:35-47) is the " +
      "fallback for a Ruby without Prism and has no JS counterpart.",
    names: ["comments", "on_comment"],
    rubyFiles: ["source_annotation_extractor.rb"],
    packages: ["trailties"],
  },
  {
    reason:
      "PERMANENT: `LineFiltering.extended` picks `MT5#run` or `MT6#run_suite` by " +
      "`Minitest::VERSION` (test_unit/line_filtering.rb:7-15). trails has one " +
      "runner, so the port carries the single `run` arm, and Minitest is not " +
      "ported (operator ruling, 2026-11-24).",
    names: ["run_suite"],
    rubyFiles: ["test_unit/line_filtering.rb"],
    packages: ["trailties"],
  },
  {
    reason:
      'PERMANENT: trailties CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)": ' +
      "`github` writes a Gemfile `github` source block, and `append_file_with_newline` " +
      "appends a Gemfile line for `gem` / `gem_group` / `github` (generators/actions.rb:125-140, " +
      ":511-515); `gem` writes the `package.json` entry instead, so neither has a mapped artifact.",
    names: ["github", "append_file_with_newline"],
    rubyFiles: ["generators/actions.rb", "generators/base.rb"],
    packages: ["trailties"],
  },
  {
    reason:
      'PERMANENT: trailties CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)": ' +
      "benchmark-ips (`add_ips_to_gemfile`, and the `ips_installed?` guard it sits behind, " +
      "rails/benchmark/benchmark_generator.rb:18-27) is a row that section marks not ported, and " +
      "`.ruby-version` (`ruby_version`, rails/app/app_generator.rb:54-56) maps onto `.node-version`, " +
      "which `node_version` already writes.",
    names: ["add_ips_to_gemfile", "ips_installed?", "ruby_version"],
    rubyFiles: [
      "generators/rails/benchmark/benchmark_generator.rb",
      "generators/rails/app/app_generator.rb",
    ],
    packages: ["trailties"],
  },
  {
    reason:
      'PERMANENT: trailties CLAUDE.md, "`TestParser` reads TypeScript, so its Ripper fallback is not ported". ' +
      "`class TestParser < Ripper` (test_unit/test_parser.rb:52-133) is the " +
      "fallback for a Ruby without Prism, parsing Ruby through Ripper's event " +
      "callbacks. The port reads TypeScript through the compiler API in the " +
      "Prism arm's `ranges`, so no Ripper event exists to handle.",
    names: [
      "initialize",
      "parse",
      "on_def",
      "on_method_add_block",
      "on_command_call",
      "first_arg",
      "just_lineno",
      "on_method_add_arg",
      "on_command",
      "on_stmts_add",
      "on_arg_paren",
      "on_bodystmt",
      "on_ident",
      "on_do_block",
      "on_stmts_new",
      "on_brace_block",
      "on_args_new",
      "on_args_add",
      "on_args_add_block",
    ],
    rubyFiles: ["test_unit/test_parser.rb"],
    packages: ["trailties"],
  },
  {
    reason:
      "`Dependencies.search_for_file` (dependencies.rb:83-90) has one caller, " +
      "`require_dependency` (dependencies/require_dependency.rb:18), which " +
      "appends `.rb` and searches `autoload_paths` to hand `Kernel#require` an " +
      "absolute path. `require_dependency` is obsolete in Rails and is not " +
      "ported: ESM has no synchronous `require`, and a constant is reached by a " +
      'plain ES import (CLAUDE.md, "Call-time constant resolution"). Scoped to ' +
      "dependencies.rb.",
    names: ["search_for_file"],
    rubyFiles: ["dependencies.rb"],
  },
  {
    reason:
      "`Date#acts_like_date?` (core_ext/date/acts_like.rb:7), DateTime's " +
      "`acts_like_date?` / `acts_like_time?` (core_ext/date_time/acts_like.rb:8-14) " +
      "and `Time#acts_like_time?` (core_ext/time/acts_like.rb:6-8) " +
      "are marker methods: Ruby reopens the class to hang an empty predicate on " +
      "it so `Object#acts_like?` can find it with `respond_to?`. Two things " +
      "follow, and they differ by receiver. (1) `Time#acts_like_time?` IS " +
      "ported, as a real marker method: trails' `::Time` is a class the port " +
      "owns (packages/date/lib/time.ts), so the reopening ports literally and " +
      "`Object.actsLike` answers its `:time` arm through `respond_to?` exactly " +
      "as Ruby does. It is skipped HERE only because activesupport cannot " +
      "reopen another package's class, so the member lands at that class rather " +
      "than at this Rails path. (2) The remaining receivers — " +
      "`Temporal.PlainDate` / `PlainDateTime` / `ZonedDateTime` / `Instant` and " +
      "a JS `Date` — are built-ins the port does not monkey-patch, so their " +
      "markers are `TEMPORAL_METHOD_TABLE` seats (packages/date/lib/acts-like.ts) " +
      "that `Object.actsLike`'s `respond_to?` finds, seated by the package that " +
      "owns the Temporal receivers rather than at this Rails path. Scoped to the three " +
      "acts_like.rb files: `TimeWithZone#acts_like_time?` is a real method on a " +
      "trails-owned class and IS ported (time-with-zone.ts:858).",
    names: ["acts_like_date?", "acts_like_time?"],
    rubyFiles: [
      "core_ext/date/acts_like.rb",
      "core_ext/date_time/acts_like.rb",
      "core_ext/time/acts_like.rb",
    ],
  },
  {
    reason:
      "ActiveSupport::Concurrency::ShareLock (concurrency/share_lock.rb) is a " +
      "reader-writer lock built on `Monitor` + `ConditionVariable`: it tracks " +
      "per-Thread share counts, blocks a thread until the waiters it conflicts " +
      "with drain, and exists because MRI preempts threads between any two " +
      "bytecodes. JS has no preemption — a turn of the event loop runs to " +
      "completion — so there is no window for the sharing/exclusive counts to " +
      "be observed torn, and nothing for a thread to block on: trails' " +
      "Interlock/Executor callers take the null lock (concurrency/null-lock.ts), " +
      "which is what Rails itself substitutes when it does not need the real " +
      "one. Scoped to share_lock.rb so `exclusive`, `sharing`, `initialize` and " +
      "`raw_state` stay expected everywhere else.",
    names: [
      "initialize",
      "raw_state",
      "start_exclusive",
      "stop_exclusive",
      "start_sharing",
      "stop_sharing",
      "exclusive",
      "sharing",
      "yield_shares",
      "busy_for_exclusive?",
      "busy_for_sharing?",
      "eligible_waiters?",
      "wait_for",
    ],
    rubyFiles: ["concurrency/share_lock.rb"],
  },
  {
    reason:
      "ActiveSupport::Testing::Parallelization::Server and ::Worker " +
      "(testing/parallelization/server.rb, worker.rb) are the two halves of the " +
      "fork-based parallel runner skipped against parallelization.rb above: the " +
      "Server is a DRb-published queue of test jobs, the Worker is the forked " +
      "child that pops from it, re-runs the setup hooks and reports back over " +
      "DRb. vitest owns process/worker parallelism and work distribution in " +
      "trails, so neither half has an object to hang off. Scoped to the two " +
      "files.",
    names: [
      "initialize",
      "record",
      "pop",
      "start_worker",
      "stop_worker",
      "active_workers?",
      "interrupt",
      "shutdown",
      "work_from_queue",
      "perform_job",
      "safe_record",
      "after_fork",
      "run_cleanup",
      "add_setup_exception",
      "set_process_title",
    ],
    rubyFiles: ["testing/parallelization/server.rb", "testing/parallelization/worker.rb"],
  },
  {
    reason:
      "ActiveSupport::Testing::Parallelization (testing/parallelization.rb) " +
      "forks OS processes, hands each one a DRb queue and re-runs the setup " +
      "hooks in the child. vitest owns process/worker parallelism in trails — " +
      "the pool, the work distribution and the per-worker setup are all its " +
      "config, not something the port reimplements — so there is no trails " +
      "object for `size` / `shutdown` / the fork hooks to hang off. Scoped to " +
      "parallelization.rb so `size`, `shutdown` and `initialize` stay expected " +
      "everywhere else.",
    names: [
      "after_fork_hooks",
      "run_cleanup_hooks",
      "initialize",
      "size",
      "shutdown",
      "after_fork_hook",
      "run_cleanup_hook",
    ],
    rubyFiles: ["testing/parallelization.rb"],
  },
  {
    reason:
      "The minitest runner plumbing on ActiveSupport::TestCase " +
      "(test_case.rb): `parallelize` / `parallelize_setup` / `parallelize_teardown` configure " +
      "the fork-based parallel runner (see the parallelization.rb group), " +
      "and `method_name` is the `alias_method :method_name, :name` onto " +
      "Minitest::Test#name. vitest is the runner in trails: it owns worker " +
      "parallelism, so none of these has a port to point at. `test_order` / " +
      "`test_order=` are NOT skipped: they read and write the " +
      "`ActiveSupport.test_order` global (test_case.rb:34-46, " +
      "active_support.rb:100), a value seat that is portable whoever runs " +
      "the tests. (The " +
      '`test "..." do` macro test_case.rb:153 extends in is skipped against ' +
      "its own file, testing/declarative.rb.) Scoped to test_case.rb — the assertion helpers this " +
      "file picks up by `include` (assert_not*, assert_raises, " +
      "assert_difference, assert_changes, assert_deprecated, stub_const, the " +
      "TimeHelpers travel/freeze family) are NOT skipped: they are portable and " +
      "still counted against testing/assertions.rb and its siblings.",
    names: ["method_name", "parallelize", "parallelize_setup", "parallelize_teardown"],
    rubyFiles: ["test_case.rb"],
  },
  {
    reason:
      "ActiveSupport::Testing::Declarative#test (testing/declarative.rb:13) is " +
      'the `test "..." do` declaration macro: it defines a `test_<name>` ' +
      "method on the class for minitest to discover by reflection. vitest " +
      'discovers nothing by reflection — a test is the `it("...")` call ' +
      "itself, which is also the spelling parity:test matches Rails test names " +
      "through — so the macro has no port to point at. Scoped to " +
      "declarative.rb, its only definition site (test_case.rb:153 merely " +
      "`extend`s the module), so `test` stays expected anywhere it is a real " +
      "method.",
    names: ["test"],
    rubyFiles: ["testing/declarative.rb"],
  },
  {
    reason:
      "MemoryStore#synchronize (memory_store.rb:191-193) is `@monitor." +
      "synchronize(&block)` — the Monitor that makes MemoryStore thread-safe " +
      "across Ruby threads. JavaScript has no threads and no preemption inside " +
      "a synchronous body, so every read_entry/write_entry the Ruby method " +
      "wraps is already atomic and a ported wrapper could only be an inert " +
      "`block()` call. Scoped to memory_store.rb so it cannot silence a " +
      "genuine `synchronize` elsewhere.",
    names: ["synchronize"],
    rubyFiles: ["cache/memory_store.rb"],
  },
  {
    reason:
      "FileStore#lock_file (file_store.rb:147-159) takes an advisory " +
      "`File::LOCK_EX` flock around a read-modify-write so concurrent " +
      "PROCESSES serialize on the entry file. There is no flock in the async " +
      "fs surface trails is allowed to use (no node:* imports), and no " +
      "portable equivalent, so the increment/decrement path runs unguarded. " +
      "Scoped to cache/file_store.rb.",
    names: ["lock_file"],
    rubyFiles: ["cache/file_store.rb"],
  },
  {
    reason:
      "`Rack::Headers` aliases `key?` to `has_key?` (headers.rb:144-147). " +
      "Dropping a predicate's `?` maps `key?` onto the TS spelling `key`, but " +
      "`headers.ts` already spells `Hash#key(value)` — the value-to-key lookup " +
      "Headers inherits rather than redefines, and which rack's own suite " +
      "exercises — at that name, so the mapped site is occupied by a DIFFERENT " +
      "Ruby method. The faithful port of the alias is `hasKey` (headers.ts:52), " +
      "the port of the `has_key?` it aliases; a second declaration could only " +
      "be a synonym under a name Rails does not have. Scoped to headers.rb so " +
      "`key?` stays expected wherever the spelling is free. `include?` and " +
      "`member?`, the other two aliases, map to free spellings and stay " +
      "reported.",
    names: ["key?"],
    rubyFiles: ["headers.rb"],
    tsMirrorName: "hasKey",
  },
  {
    reason:
      "PERMANENT — `ActiveRecord::Core#to_ary` (core.rb:822-832) is private and answers " +
      "`nil`, defined only so `Array#flatten` does not reach a record's " +
      "`method_missing`. A trails record has no `method_missing` to reach " +
      '(CLAUDE.md § "Records are not Proxies"), and a private method is ' +
      'visible to `rbObjRespondTo` (CLAUDE.md § "Method visibility is ' +
      'compile-time only"), so a `toAry` member would make every record ' +
      "answer `respond_to?(:to_ary)`, which Rails' record does not: " +
      "`serializable_hash` (active_model/serialization.rb:141) and " +
      "`fields_for_with_nested_attributes` (form_helper.rb:2713-2718) branch " +
      "on it. Scoped to core.rb, and to base.rb, which includes `Core`, so " +
      "every other `to_ary` stays scored.",
    names: ["to_ary"],
    rubyFiles: ["core.rb", "base.rb"],
  },
  {
    reason:
      "`ActiveRecord::Relation#then` (relation.rb:1157-1165) chains a block " +
      "onto the relation's `@future_result`, else falls to `Kernel#then`. A " +
      "trails relation is evaluated by an async query, so `Relation.prototype` " +
      "carries the `then` / `catch` / `finally` that `await rel` calls, " +
      "installed by `applyThenable` and declared on the class without a body " +
      '(packages/activerecord/CLAUDE.md § "`Relation` is evaluated by an ' +
      'async query"). Scoped to relation.rb so `FutureResult#then` and any ' +
      "other definition stay scored.",
    names: ["then"],
    rubyFiles: ["relation.rb"],
  },
  {
    reason:
      "`OutputBuffer` delegates `encoding`, `encode!` and `force_encoding` to its " +
      "raw String (buffers.rb:27). " +
      "Each reads or rewrites a String's encoding tag, which a JS string does not " +
      'have (CLAUDE.md § "A String has no encoding tag either"). PERMANENT.',
    names: ["encoding", "encode!", "force_encoding"],
    rubyFiles: ["buffers.rb"],
    packages: ["actionview"],
  },
  {
    reason:
      "`Template#offset` and `#locals_code` (template.rb:541-576) build the " +
      "`module_eval` line offset and the Ruby locals binding of `compiled_source`, " +
      "which `virtualizeTse` writes as TypeScript at build time; " +
      "`#find_node_by_id` (template.rb:405-415) walks the Prism tree `spot` " +
      'parses, and `spot` is line-based (CLAUDE.md § "Templates are ' +
      'precompiled"). PERMANENT.',
    names: ["offset", "locals_code", "find_node_by_id"],
    rubyFiles: ["template.rb"],
    packages: ["actionview"],
  },
];

function scopedSkipAppliesIn(g: ScopedSkipGroup, pkg: string | undefined): boolean {
  return pkg === undefined || g.packages === undefined || g.packages.includes(pkg);
}

/** True when `rubyName` should be skipped specifically within `rubyFile`. */
export function isScopedSkip(rubyName: string, rubyFile: string, pkg?: string): boolean {
  return SCOPED_SKIP_GROUPS.some(
    (g) =>
      g.names.includes(rubyName) && g.rubyFiles.includes(rubyFile) && scopedSkipAppliesIn(g, pkg),
  );
}

/**
 * {@link ScopedSkipGroup.tsMirrorName} for `rubyName` in `rubyFile`, always as
 * a list, or null when the scoped skip declares no faithful TS spelling (or
 * doesn't apply).
 */
export function scopedSkipMirrorName(
  rubyName: string,
  rubyFile: string,
  pkg?: string,
): string[] | null {
  for (const g of SCOPED_SKIP_GROUPS) {
    if (g.tsMirrorName === undefined || !scopedSkipAppliesIn(g, pkg)) continue;
    if (g.names.includes(rubyName) && g.rubyFiles.includes(rubyFile)) {
      return typeof g.tsMirrorName === "string" ? [g.tsMirrorName] : g.tsMirrorName;
    }
  }
  return null;
}

/**
 * The candidates a scoped skip's `tsMirrorName` spellings contribute. A port
 * spread over several declarations is credited only when EVERY spelling is
 * declared; otherwise the undeclared ones are the candidates, so the method
 * reports missing under a name that is really absent.
 */
export function scopedSkipMirrorCandidates(
  tsMirrorNames: string[],
  tsMethods: ReadonlySet<string>,
): string[] {
  const absent = tsMirrorNames.filter((n) => !tsMethods.has(n));
  return absent.length === 0 ? tsMirrorNames : absent;
}

/**
 * A Ruby class that exists only to paper over a gap in the Ruby standard
 * library that JavaScript has no gap in — so there is no TS class to mirror
 * and no TS method to name. Unlike {@link SKIP_GROUPS}, this is class-level:
 * both the method comparison and the inheritance check consult it, so the
 * class is neither expected as a superclass host nor scored for its members.
 *
 * This is deliberately narrow. A class trails simply has not ported yet is a
 * gap and belongs in `unported-files.ts` (whole file) or stays reported.
 */
export interface RubyOnlyClass {
  fqn: string;
  reason: string;
}

export const RUBY_ONLY_CLASSES: RubyOnlyClass[] = [
  {
    fqn: "I18n::JSON",
    reason:
      "`i18n/lib/i18n/backend/key_value.rb:7-22` defines `I18n::JSON` at load " +
      "time as whichever JSON library is installed — `:11`/`:14` wrap `Oj` in " +
      "`encode`/`decode` when the gem is present, and `:19`-`:21` falls back " +
      "to `JSON = ActiveSupport::JSON`. It is a library-selection shim, not " +
      "behavior: JavaScript has `JSON` in the language, and its " +
      "`stringify`/`parse` are that `encode`/`decode`, which is what " +
      "`KeyValue` calls directly (`packages/i18n/lib/backend/key-value.ts`). " +
      "Mirroring it would mean adding a trails class whose whole body " +
      "forwards to a global the language already provides.",
  },
];

const RUBY_ONLY_CLASS_FQNS = new Set(RUBY_ONLY_CLASSES.map((c) => c.fqn));

/**
 * A Ruby class whose methods are credited to a TS class of another name, so
 * the inheritance check must not look for a TS class under the Ruby name.
 * Unlike {@link RUBY_ONLY_CLASSES}, the method comparison still scores it.
 */
export const INHERITANCE_SKIP_CLASSES: RubyOnlyClass[] = [
  {
    fqn: "Rails::TestUnitReporter",
    reason:
      'PERMANENT: packages/trailties/CLAUDE.md, "`TestUnitReporter` has no `Minitest::StatisticsReporter` superclass (`test_unit/reporter.rb:7`)".',
  },
  {
    fqn: "Rails::TestUnit::TestParser",
    reason:
      'PERMANENT: packages/trailties/CLAUDE.md, "`TestParser` reads TypeScript, so its Ripper fallback is not ported": `class TestParser < Ripper` (test_unit/test_parser.rb:52) is the fallback.',
  },
  {
    fqn: "ActionView::DependencyTracker::RubyTracker",
    reason:
      'packages/actionview/CLAUDE.md, "`TSETracker` answers what `RubyTracker` ' +
      'answers": by operator ruling (2026-10-18) there is no `RubyTracker`; ' +
      "`ruby_tracker.rb` maps onto `dependency-tracker/tse-tracker.ts`, whose " +
      "`TSETracker` carries its methods.",
  },
  {
    fqn: "Hash",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Class",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "DateTime",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "ERB",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "File",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Integer",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Object",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
  {
    fqn: "Data",
    reason:
      'PERMANENT: an activesupport core-class reopen with no trails class — CLAUDE.md, "Core extensions are not installed on native prototypes".',
  },
];

const INHERITANCE_SKIP_CLASS_FQNS = new Set(INHERITANCE_SKIP_CLASSES.map((c) => c.fqn));

/** True when `fqn` names an {@link INHERITANCE_SKIP_CLASSES} entry. */
export function isInheritanceSkipClass(fqn: string): boolean {
  return INHERITANCE_SKIP_CLASS_FQNS.has(fqn);
}

/** True when `fqn` names a {@link RUBY_ONLY_CLASSES} entry. */
export function isRubyOnlyClass(fqn: string): boolean {
  return RUBY_ONLY_CLASS_FQNS.has(fqn);
}

/**
 * A group of Ruby method names whose arity is *intentionally* allowed to diverge
 * from the TS port. Like {@link SkipGroup} but scoped: `rubyFiles` restricts the
 * override to the Ruby source files (path relative to the package lib root, as
 * emitted in arity-mismatches.json) where the divergence is documented. Scoping
 * is mandatory so a generic name (`match?`, `parse_float`) suppressed for one
 * package can't silence a real gap in another that happens to share the name.
 */
export interface ArityOverrideGroup {
  reason: string;
  names: string[];
  rubyFiles: string[];
}

/**
 * Ruby method+file pairs whose arity is *intentionally* allowed to diverge from
 * the TS port; the advisory arity check (compare.ts) suppresses these. For
 * documented deliberate differences only, NOT to silence real gaps.
 */
export const ARITY_OVERRIDE_GROUPS: ArityOverrideGroup[] = [
  {
    reason:
      "`validates_size_of` is `alias_method :validates_size_of, :validates_length_of`, " +
      "so the Ruby extractor records the alias with zero positional params (the " +
      "alias definition carries no signature) while the TS port spells the real " +
      "`(attribute, options)` signature it forwards to.",
    names: ["validates_size_of"],
    rubyFiles: ["api.rb", "model.rb", "validations.rb", "validations/absence.rb"],
  },
  {
    reason:
      "`match?` is `delegate :match?, to: :@name` (forwards to String#match?), so the " +
      "Ruby extractor records the delegation with zero positional params while the TS " +
      "port spells the real `(pattern)` signature.",
    names: ["match?"],
    rubyFiles: ["naming.rb"],
  },
  {
    reason:
      "`build_having_clause` is `alias :build_having_clause :build_where_clause` " +
      "(query_methods.rb:1654), so the Ruby extractor records the alias with zero " +
      "positional params while the TS port spells the real `(opts, rest)` signature " +
      "it forwards to build_where_clause.",
    names: ["build_having_clause"],
    rubyFiles: ["relation/query_methods.rb", "relation.rb"],
  },
  {
    reason:
      "Static-host porting pattern (CLAUDE.md): these Rails instance/class methods " +
      "are ported as free functions taking the host class explicitly as a leading " +
      "`cls` param, so the TS arity is one higher than Rails. The receiver is the " +
      "definitional self, not a real extra argument.",
    names: ["apply_pending_attribute_modifications", "reset_default_attributes"],
    rubyFiles: ["attribute_registration.rb"],
  },
  {
    reason:
      "The real `parse_float` port is `parseFloatRails(num, precision, scale?)`, " +
      "bound to the validator via prototype assignment plus a `declare parseFloat` " +
      "type member; the by-name candidate pool only sees the zero-arg `declare` " +
      "form, not the implementation's arity.",
    names: ["parse_float"],
    rubyFiles: ["validations/numericality.rb"],
  },
  {
    reason:
      "`prepare_delete_statement` is `alias :prepare_delete_statement :prepare_update_statement` " +
      "in both to_sql.rb and mysql.rb, so the Ruby extractor records the alias with zero " +
      "positional params (the alias definition carries no signature) while the TS port spells " +
      "the real `(o)` signature it forwards to.",
    names: ["prepare_delete_statement"],
    rubyFiles: ["visitors/to_sql.rb", "visitors/mysql.rb"],
  },
  {
    reason:
      "Arel::Visitors::ToSql aliases a family of Ruby value classes to a shared " +
      "visitor body (`alias :visit_X :unsupported`, `:visit_Set :visit_Array`, " +
      "`:visit_Arel_Nodes_Quoted :visit_Arel_Nodes_Casted`), so the Ruby extractor " +
      "records each alias with zero positional params (the alias definition carries " +
      "no signature) while the TS port spells the real `(o)` / `(o, collector)` " +
      "signature it forwards to. (ToSql-only names; aliases also defined in dot.rb " +
      "live in the shared group below.)",
    names: [
      "visit_Arel_Nodes_Quoted",
      "visit_ActiveSupport_Multibyte_Chars",
      "visit_ActiveSupport_StringInquirer",
      "visit_Class",
      "visit_Hash",
      "visit_String",
    ],
    rubyFiles: ["visitors/to_sql.rb"],
  },
  {
    reason:
      "Arel::Visitors::Dot aliases its node visitors to shared bodies " +
      "(`visit__regexp`, `visit__no_edges`, `visit__children`, `visit_String`, " +
      "`visit_Array`), so the Ruby extractor records each alias with zero positional " +
      "params (the alias definition carries no signature) while the TS port spells " +
      "the real `(o)` signature it forwards to. (Dot-only names; aliases also defined " +
      "in to_sql.rb live in the shared group below.)",
    names: [
      "visit_Arel_Nodes_Regexp",
      "visit_Arel_Nodes_NotRegexp",
      "visit_Arel_Nodes_CurrentRow",
      "visit_Arel_Nodes_Distinct",
      "visit_Arel_Nodes_And",
      "visit_Arel_Nodes_Or",
      "visit_Arel_Nodes_With",
      "visit_Integer",
      "visit_Arel_Nodes_SqlLiteral",
    ],
    rubyFiles: ["visitors/dot.rb"],
  },
  {
    reason:
      "Ruby value-class visit aliases defined in BOTH to_sql.rb (alias to " +
      "`unsupported`) and dot.rb (alias to `visit_String`/`visit_Array`); the " +
      "extractor reads each alias as zero-arg in either file while the TS ports spell " +
      "the real `(o)` signature. Scoped to both files (one entry per name keeps the " +
      "override-name set globally unique).",
    names: [
      "visit_BigDecimal",
      "visit_Date",
      "visit_DateTime",
      "visit_FalseClass",
      "visit_Float",
      "visit_NilClass",
      "visit_Symbol",
      "visit_Time",
      "visit_TrueClass",
      "visit_Set",
    ],
    rubyFiles: ["visitors/to_sql.rb", "visitors/dot.rb"],
  },
];

/** Map of overridden Ruby method name → the set of Ruby files it's overridden in. */
const ARITY_OVERRIDE_FILES = new Map<string, Set<string>>();
for (const g of ARITY_OVERRIDE_GROUPS) {
  for (const name of g.names) {
    const files = ARITY_OVERRIDE_FILES.get(name) ?? new Set<string>();
    for (const f of g.rubyFiles) files.add(f);
    ARITY_OVERRIDE_FILES.set(name, files);
  }
}

/** True when the advisory arity check should skip this Ruby method in this file. */
export function isArityOverridden(rubyName: string, rubyFile: string): boolean {
  return ARITY_OVERRIDE_FILES.get(rubyName)?.has(rubyFile) ?? false;
}

/**
 * Camel-prefixes that are *already* predicates, so the bare camel form is the
 * canonical candidate and the `is*` form is only a disambiguating fallback
 * (e.g. `hasOne` + `isHasOne`). `rubyMethodToTs` matches on these and the
 * generated conventions doc enumerates them — keeping the single list here
 * means the doc can't name a different set than the matcher actually uses.
 */
export const ALREADY_PREDICATE_PREFIXES = [
  "has",
  "supports",
  "can",
  "should",
  "needs",
  "includes",
  "responds",
  "allows",
  "uses",
];

const ALREADY_PREDICATE_RE = new RegExp(`^(${ALREADY_PREDICATE_PREFIXES.join("|")})`);

/**
 * Bare Ruby predicates whose faithful TS port is a native JS *containment*
 * spelling rather than either camel form. `include?` ports to `.includes()`,
 * so without this the only candidates are `isInclude` / `include` — neither of
 * which exists on a JS string or array, and every such port had to be
 * hand-excluded from the call ratchet.
 *
 * The extra name is appended as a LAST candidate, so ports that already spell
 * `isInclude()` (CollectionAssociation, Clusivity) keep matching exactly as
 * before; this only widens what counts, it can never take a match away.
 */
/**
 * Bare predicates that Rails itself aliases to a `has_*?` method, mapped to the
 * `has*` spelling a port may use. The Rails alias is the parity basis:
 * `value?` is `alias value? has_value?`
 * (actionpack/lib/action_controller/metal/strong_parameters.rb:1001), and
 * `key?` is `alias :key? :has_key?`
 * (actionpack/lib/action_dispatch/request/session.rb:138,
 * rack/lib/rack/headers.rb:148). A blanket `has*` for every bare predicate is
 * NOT offered: `class_attribute :encrypted_attributes` generates a public
 * `encrypted_attributes?` whose `hasEncryptedAttributes` would collide with the
 * private `has_encrypted_attributes?`
 * (activerecord/lib/active_record/encryption/encryptable_record.rb:204).
 *
 * Appended as a LAST candidate, so it only widens what counts.
 */
const HAS_PREDICATE_ALIASES = new Map<string, string>([
  ["key?", "hasKey"],
  ["value?", "hasValue"],
]);

/**
 * Bare predicates whose subject is a plural noun, mapped to the `has*` spelling a
 * port may use (`active_connections?` → `hasActiveConnections`). Every
 * plural-noun predicate in `vendor/rails/*\/lib` that is not already verb-led
 * (`supports_*?`, `*_exists?`, `matches?`, `has_*?`) is admitted, flag or
 * existence test alike: `has*` is offered, never imposed, so the port picks the
 * reading. `active_connections?`
 * (activerecord/lib/active_record/connection_adapters/abstract/connection_handler.rb:157)
 * is the case that motivated it.
 *
 * Kept apart from {@link HAS_PREDICATE_ALIASES}, whose admission rule — Rails
 * itself aliases the name to a `has_*?` method — these do not meet. None of
 * them has a `has_*?` sibling in `vendor/rails/*\/lib`, so the
 * `encrypted_attributes?` collision that rule guards against cannot arise.
 *
 * Appended as a LAST candidate, so it only widens what counts.
 */
const PLURAL_PREDICATE_ALIASES = new Map<string, string>(PLURAL_PREDICATE_ALIAS_ROWS);

const CONTAINMENT_PREDICATE_ALIASES = new Map<string, string>([
  // `member?` is a Ruby alias of `include?` in Rails (finder_methods.rb,
  // strong_parameters.rb), so it gets the same containment spelling.
  ["include?", "includes"],
  ["member?", "includes"],
  // ActiveSupport's `exclude?` (Enumerable/String core-ext) is the negation;
  // a port spells it `excludes`.
  ["exclude?", "excludes"],
  // `key?` / `has_key?` stay OUT, settled: `has` is their only JS analogue and
  // is too generic as a method-NAME candidate — it would match any unrelated
  // `has()` in the file. Nothing is lost. Both Rails classes defining the
  // predicate already port under the names the rules above produce unaided:
  // `HashWithIndifferentAccess#key?`/`has_key?`/`member?`
  // (hash_with_indifferent_access.rb:150-156) is `key()`/`hasKey()`/`member()`,
  // and `Parameters#has_key?`/`key?` (strong_parameters.rb:253-254) likewise.
  // `has` remains a CALL alias in `JS_ENUMERABLE_ALIASES`, where the file's
  // symbol set is not at stake.
]);

/**
 * Convert Ruby method name → candidate TS names to try matching.
 *
 * Returns null if the method should be skipped entirely. Otherwise
 * returns one or more candidate TS names; compare.ts matches the first
 * candidate found in the target file's symbol set.
 *
 * Predicate naming policy:
 *   - `is_*?` returns ONLY the camel form (`is_number?` → ["isNumber"]).
 *     The doubled `isIsNumber` form is always redundant — Ruby already
 *     conveys the predicate via the `is_` prefix.
 *   - Other already-predicate prefixes (`has_*?`, `supports_*?`,
 *     `can_*?`, …) keep BOTH the camel form and the isPrefixed form
 *     (`has_attribute?` → ["hasAttribute", "isHasAttribute"]). The
 *     isPrefixed fallback exists because trails sometimes needs the
 *     disambiguating alias when the bare name collides with a Rails
 *     macro — e.g. Reflection exposes `isHasOne()` alongside the
 *     `Model.hasOne` association declaration.
 *   - Bare predicates (`valid?`, `blank?`) return both forms with the
 *     isPrefixed form first (`valid?` → ["isValid", "valid"]).
 *   - Bare predicates Rails aliases to a `has_*?` method
 *     ({@link HAS_PREDICATE_ALIASES}) append that `has*` spelling
 *     (`value?` → ["isValue", "value", "hasValue"]).
 *   - Bare plural-noun predicates
 *     ({@link PLURAL_PREDICATE_ALIASES}) append the `has*` spelling
 *     (`active_connections?` → ["isActiveConnections", "activeConnections",
 *     "hasActiveConnections"]).
 *   - Containment predicates (`include?`, `member?`, `exclude?`) append
 *     the native JS spelling as a further candidate
 *     (`include?` → ["isInclude", "include", "includes"]).
 *   - No predicate is ever offered a `Q`-suffixed spelling
 *     (`activeConnectionsQ`); `xQ` is not a trails spelling of `x?`.
 */
export function rubyMethodToTs(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
  pkg?: string,
): string[] | null {
  if (SKIP.has(name) && !isScoredProtocolDefinition(name, pkg)) return null;
  return rubyMethodToTsIgnoringSkip(name, siblingRubyNames);
}

/**
 * {@link rubyMethodToTs} for a CALL made in a body of package `pkg`: a
 * {@link PROTOCOL_DEFINITION_NAMES} name is mapped where `pkg` is in
 * {@link PROTOCOL_CALL_ENROLLED_PACKAGES}, and skipped elsewhere as before.
 */
export function rubyCallToTs(name: string, pkg: string | undefined): string[] | null {
  if (name === "new") return ["constructor"];
  if (
    pkg !== undefined &&
    PROTOCOL_CALL_ENROLLED_PACKAGES.has(pkg) &&
    PROTOCOL_DEFINITION_NAMES.includes(name)
  ) {
    return rubyMethodToTsIgnoringSkip(name);
  }
  return rubyMethodToTs(name);
}

function isScoredProtocolDefinition(name: string, pkg: string | undefined): boolean {
  return (
    pkg !== undefined &&
    PROTOCOL_DEFINITION_ENROLLED_PACKAGES.has(pkg) &&
    PROTOCOL_DEFINITION_NAMES.includes(name)
  );
}

/**
 * Ruby's copy hooks, each mapped to the copy methods that run it. `Object#dup`
 * calls `initialize_dup` and `Object#clone` calls `initialize_clone`, both of
 * which default to `initialize_copy`, and JS has no `Object#dup`, so a port
 * may land the hook's body in either hook's spelling or in an own copy method
 * that runs it. compare.ts lets one TS member answer only one hook per file.
 */
export const COPY_HOOKS: ReadonlyMap<string, readonly string[]> = new Map([
  ["initialize_copy", ["dup", "clone"]],
  ["initialize_dup", ["dup"]],
]);

/**
 * {@link rubyMethodToTs} without the {@link SKIP} gate.
 *
 * A SKIP entry means "don't expect a TS counterpart" for *scoring coverage* —
 * it does NOT mean the Ruby method is absent. extra-surface needs the opposite
 * question answered: given that this Ruby file really does define `freeze` /
 * `inspect` / `to_h`, what would a faithful TS override be called? Only this
 * entry point answers it; the SKIP gate stays in place for compare.ts, so a
 * skipped method still never counts as a missing port.
 */
/** Ruby names whose TS counterpart is a fixed JS spelling, not a portable identifier. */
const FIXED_TS_SPELLINGS = new Set([
  "initialize",
  "new",
  "to_s",
  "to_str",
  "to_json",
  "to_sql",
  "-@",
]);

export function rubyMethodToTsIgnoringSkip(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
): string[] | null {
  const candidates = rubyMethodToTsWithoutUnderscore(name, siblingRubyNames);
  if (candidates === null) return null;
  // trails prefixes a private helper with `_` to keep it off the public
  // surface — the convention `packages/parity/eslint/rails-private-methods.json` is generated
  // from — so Ruby's `convert_value_to_parameters` legitimately ports as
  // `_convertValueToParameters`. The underscored spelling is offered LAST, so it
  // only ever widens what counts and can never move an existing pairing.
  // The fixed JS spellings (`constructor`, `toString`, `toJSON`, `toSql`,
  // `negate`) are language-mandated names, never private-helper names, so they
  // are left alone.
  if (FIXED_TS_SPELLINGS.has(name)) return candidates;
  const underscored = candidates
    .filter((c) => /^[a-zA-Z][A-Za-z0-9]*$/.test(c))
    .map((c) => "_" + c);
  return [...new Set([...candidates, ...underscored])];
}

/**
 * The TS candidates for a class's own `self.new`, or for a `ClassMethods#new`
 * a class in the same Ruby file extends (RFC 0188). Ruby's `Klass.new` and
 * JS's `new Klass` are one operation, so it is the constructor whether or not
 * an `initialize` sits beside it. `rubyMethodToTs("new", …)` is the rule for
 * every other `new`.
 */
export const OWN_NEW_TS_CANDIDATES: readonly string[] = ["constructor"];

function rubyMethodToTsWithoutUnderscore(
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
): string[] | null {
  if (OPERATORS.has(name)) return null;
  // An instance-level or module-level `new` beside `initialize`
  // (`ActionController::Renderer#new`, `renderer.rb:72`, next to `#initialize`
  // at `:111`) WRAPS the constructor; it is a second Ruby member, not a second
  // spelling of the same one.
  if (name === "new" && siblingRubyNames?.has("initialize") === true) return null;
  if (name === "initialize") return ["constructor"];
  if (name === "new") return ["constructor", "new"];
  if (name === "to_s" || name === "to_str") return ["toString"];
  if (name === "to_json") return ["toJSON"];
  if (name === "to_sql") return ["toSql"];
  // Ruby unary minus (`-@`) ports to a named `negate` method (e.g.
  // ActiveSupport::Duration#-@ → Duration#negate).
  if (name === "-@") return ["negate"];
  if (name === "to_a") return ["toA", "toArray"];
  if (COPY_HOOKS.has(name)) {
    const own = snakeToCamel(name);
    const other = [...COPY_HOOKS.keys()].filter((h) => h !== name).map(snakeToCamel);
    const copies = COPY_HOOKS.get(name)!.filter((c) => siblingRubyNames?.has(c) !== true);
    return [own, ...other, ...copies];
  }

  if (name.endsWith("?")) {
    const base = name.slice(0, -1);
    const camel = snakeToCamel(base);
    // When the Ruby file ALSO defines the bare `foo` next to `foo?`
    // (`Logger#debug` and `Logger#debug?`), the camel candidate `debug` names
    // the sibling, and pairing `debug?` with the port of `debug` compares two
    // unrelated bodies. The quoted literal spelling is a legal TS member name
    // and is how trails ports such a predicate (`get "debug?"` in logger.ts),
    // so offer it FIRST in that case — and only in it, so no existing pairing
    // moves.
    const collides = siblingRubyNames?.has(base) === true;
    const literal = collides ? [snakeToCamel(base) + "?"] : [];
    const lead = /^_*/.exec(camel)![0];
    const isPrefixed = lead + "is" + camel.slice(lead.length).replace(/^./, (c) => c.toUpperCase());
    // Names already starting with `is_` collapse to one candidate so
    // `is_number?` → ["isNumber"] (not ["isIsNumber", "isNumber"]).
    // The `isPrefixed` form is intentionally NOT offered as a fallback
    // here — Ruby already conveys the predicate via the `is_` prefix,
    // and offering `isIsNumber` would let a trails author land that
    // doubled form and still get parity:api credit. Test on the Ruby
    // base name (with the underscore) so e.g. `isolation_level?` —
    // which camelizes to `isolationLevel` — is NOT swept into this
    // branch.
    if (base.startsWith("is_")) {
      return [...literal, camel];
    }
    // Other already-predicate Ruby prefixes (has_one?, supports_x?,
    // can_y?, …) keep both candidates: the canonical camel form
    // (`hasOne`) and the isPrefixed fallback (`isHasOne`). The
    // fallback exists because trails sometimes needs the disambiguating
    // alias when the bare name collides with a macro (e.g. Reflection
    // exposes `isHasOne()` as a predicate alongside the `Model.hasOne`
    // association declaration).
    if (ALREADY_PREDICATE_RE.test(camel)) {
      return [...literal, camel, isPrefixed];
    }
    const containment = CONTAINMENT_PREDICATE_ALIASES.get(name);
    if (containment !== undefined) {
      return [...literal, isPrefixed, camel, containment];
    }
    const hasAlias = HAS_PREDICATE_ALIASES.get(name) ?? PLURAL_PREDICATE_ALIASES.get(name);
    return [...literal, isPrefixed, camel, ...(hasAlias === undefined ? [] : [hasAlias])];
  }

  if (name.endsWith("!")) {
    const base = name.slice(0, -1);
    return [snakeToCamel(base) + "Bang"];
  }

  if (name.endsWith("=")) {
    const base = name.slice(0, -1);
    // A Ruby PREDICATE writer carries the `?` into the writer name —
    // `Struct.new(:exclude_end?)` generates `exclude_end?=` alongside its
    // `exclude_end?` reader. The `?` is not a legal TypeScript identifier
    // character, so strip it before spelling the candidates; the reader half
    // is already handled by the predicate rules below.
    const camel = snakeToCamel(base.endsWith("?") ? base.slice(0, -1) : base);
    // Underscore-prefixed writers are `class_attribute` storage slots
    // (`_reflections=`), never blocking writers — `set_reflections` would only
    // be a nonsense candidate, so they keep the bare form alone.
    if (camel.startsWith("_")) return [camel];
    // `setX` is offered *after* the bare camel name so plain-value writers
    // (`table_name=`) keep matching the accessor they always matched. It exists
    // for writers whose Rails body blocks on I/O — has_one's `#{name}=`
    // persists the displacement inline (has_one_association.rb:59-84) — which a
    // synchronous JS property setter cannot express; the awaitable `set#{Name}`
    // is the faithful rendering there (RFC 0068).
    const setter = "set" + camel.charAt(0).toUpperCase() + camel.slice(1);
    // …unless the Ruby surface also defines the *reader* `#{base}`: that reader
    // has already claimed the bare camel name, so leaving it first here
    // resolves the writer to the reader's body and reports every call the
    // writer's Ruby body makes as missing (`Date.beginning_of_week=` →
    // `beginningOfWeek`, losing `find_beginning_of_week!`). With the pair
    // present, `set#{Name}` is the only spelling that can be the writer.
    // …and only when Ruby has no `set_#{base}` of its own: `content_type=`
    // sits next to a private `set_content_type` (actionpack
    // `http/response.rb:75-81`), whose port already owns `setContentType`.
    const readerBase = base.endsWith("?") ? base.slice(0, -1) : base;
    if (siblingRubyNames?.has(base) && !siblingRubyNames.has(`set_${readerBase}`))
      return [setter, camel];
    return [camel, setter];
  }

  return [snakeToCamel(name)];
}

/**
 * Render the Ruby→TypeScript naming conventions as Markdown.
 *
 * This is the single source of truth for the agent-facing conventions doc:
 * `packages/parity/lib/conventions-doc.ts` writes the return value to a file
 * and CI re-runs it with `--check` to fail on drift. Everything that can be
 * derived from the live tables (operators, token renames, path aliases, the
 * skip list, worked examples) is computed here rather than hand-written, so
 * the doc is structurally incapable of going stale; only the prose policy
 * lines below are authored, and they live next to the code they describe.
 */
export function explainConventions(): string {
  // Render the candidate TS *symbol names* (not call expressions) — a Ruby
  // setter like `name=` maps to a symbol named `name`, which may be a method
  // or an accessor, so trailing `()` would be misleading.
  const example = (ruby: string): string => {
    const ts = rubyMethodToTs(ruby);
    if (ts === null) return "_(skipped)_";
    return ts.map((c) => `\`${c}\``).join(" or ");
  };

  const renameRows = Object.entries(TOKEN_RENAMES)
    .map(([from, to]) => `| \`${from}\` | \`${to}\` |`)
    .join("\n");

  const pathAliasRows = Object.entries(PATH_SEGMENT_ALIASES)
    .map(([from, to]) => `| \`${from}\` | \`${to}\` |`)
    .join("\n");

  const operatorList = [...OPERATORS].map((o) => `\`${o}\``).join(", ");

  // Enumerate the real already-predicate prefix list (not a hand-picked
  // subset) so the row can't name a different set than the matcher uses.
  const predicatePrefixes = ALREADY_PREDICATE_PREFIXES.map((p) => `\`${p}_*?\``).join(" / ");

  const hasPredicates = [...HAS_PREDICATE_ALIASES.keys()].map((n) => `\`${n}\``).join(" / ");
  const pluralPredicates = [...PLURAL_PREDICATE_ALIASES.keys()].map((n) => `\`${n}\``).join(" / ");
  const containmentPredicates = [...CONTAINMENT_PREDICATE_ALIASES.keys()]
    .map((n) => `\`${n}\``)
    .join(" / ");

  const skipSections = SKIP_GROUPS.map((g) => {
    const names = g.names.map((n) => `\`${n}\``).join(", ");
    return `- ${g.reason}\n  - ${names}`;
  }).join("\n");

  const rubyOnlyClassSections = RUBY_ONLY_CLASSES.map(
    (c) => `- \`${c.fqn}\`\n  - ${c.reason}`,
  ).join("\n");

  const arityOverrideSections = ARITY_OVERRIDE_GROUPS.map((g) => {
    const names = g.names.map((n) => `\`${n}\``).join(", ");
    return `- ${g.reason}\n  - ${names}`;
  }).join("\n");

  const scopedSkipSections = SCOPED_SKIP_GROUPS.map((g) => {
    const names = g.names.map((n) => `\`${n}\``).join(", ");
    const files = g.rubyFiles.map((f) => `\`${f}\``).join(", ");
    const mirror =
      g.tsMirrorName === undefined
        ? ""
        : `; ported in TS as ${[g.tsMirrorName]
            .flat()
            .map((n) => `\`${n}\``)
            .join(" / ")}`;
    return `- ${g.reason}\n  - ${names} (only in: ${files}${mirror})`;
  }).join("\n");

  return `# Ruby → TypeScript naming conventions

<!-- GENERATED FILE — do not edit by hand.
     Regenerate with \`pnpm parity:api:conventions\`. The source of truth is
     \`explainConventions()\` in packages/parity/lib/conventions.ts; CI runs
     \`tsx packages/parity/lib/conventions-doc.ts --check\` and fails if this
     file drifts from it. -->

These are the exact rules \`parity:api\` uses to match a Ruby method or file to
its trails TypeScript counterpart. Follow them when porting Rails code so the
comparison credits your implementation.

## Method names

The Example column shows the TS **symbol name(s)** parity:api looks for (it
matches the first candidate present in the target file), not a call expression.

| Ruby | TypeScript | Example |
| ---- | ---------- | ------- |
| \`predicate?\` (bare) | \`is*\` prefix, then camel | \`valid?\` → ${example("valid?")} |
| ${hasPredicates} | \`is*\` / camel / the \`has*\` spelling of the \`has_*?\` Rails aliases it to | \`value?\` → ${example("value?")} |
| ${pluralPredicates} | \`is*\` / camel / \`has*\` (plural-noun subject) | \`active_connections?\` → ${example("active_connections?")} |
| \`is_*?\` | camel form (no doubled \`isIs*\`) | \`is_number?\` → ${example("is_number?")} |
| ${predicatePrefixes} | camel form + \`is*\` fallback | \`has_attribute?\` → ${example("has_attribute?")} |
| ${containmentPredicates} | \`is*\` / camel / native JS spelling | \`include?\` → ${example("include?")} |
| \`name!\` (bang) | \`*Bang\` suffix | \`save!\` → ${example("save!")} |
| \`name=\` (setter) | bare camel name, \`set*\` fallback | \`table_name=\` → ${example("table_name=")} |
| \`initialize\` / \`new\` | \`constructor\` | \`initialize\` → ${example("initialize")} |
| \`to_s\` / \`to_str\` | \`toString\` | \`to_s\` → ${example("to_s")} |
| \`to_json\` | \`toJSON\` | \`to_json\` → ${example("to_json")} |
| \`to_sql\` | \`toSql\` | \`to_sql\` → ${example("to_sql")} |
| \`-@\` (unary minus) | \`negate\` | \`-@\` → ${example("-@")} |
| everything else | \`snake_case\` → \`camelCase\` | \`has_many\` → ${example("has_many")} |

Constructor details: a class's own \`self.new\` is the constructor, as
\`initialize\` is: Ruby's \`Klass.new\` and JS's \`new Klass\` are one operation
(\`ActiveSupport::TimeZone.new\`, \`values/time_zone.rb:216\`, beside
\`#initialize\` at \`:301\`). Where a class defines both, the call gates compare
the constructor against \`new\` then \`initialize\`, with \`new\`'s \`super\` spent
on \`initialize\`. A \`ClassMethods#new\` in the class's own Ruby file pairs the
same way. A module's \`initialize\`, or a \`ClassMethods#new\`, defined in another
Ruby file is matched through the \`@inlinedFrom\` tag on the constructor it is
inlined into (RFC 0188), and a module method whose body calls \`super\` through
the tag on the includer's method of the same name (RFC 0197).

Any other \`new\`, an instance method or a module's own \`self.new\`, maps to
\`constructor\` only when its Ruby file does NOT also define \`initialize\`.
Beside \`initialize\` (\`ActionController::Renderer#new\`, \`renderer.rb:72\`,
next to \`#initialize\` at \`:111\`) it WRAPS the constructor, so it is a second
Ruby member, not a second spelling of the same one.

Predicate-form details: a predicate whose Ruby file ALSO defines the bare name
(\`Logger#debug\` next to \`Logger#debug?\`) offers the QUOTED LITERAL spelling
first — \`get "debug?"\` — because its camel candidate names the sibling, not the
predicate. \`is_*?\` collapses to a single camel candidate so trails can't
land the redundant doubled \`isIsNumber\`. Already-predicate prefixes keep the
\`is*\` fallback because the disambiguating alias is sometimes needed when the bare
name collides with a macro (e.g. \`isHasOne()\` alongside the \`Model.hasOne\`
declaration). A \`Q\` suffix (\`activeConnectionsQ\`) is never a
candidate: \`xQ\` is not a trails spelling of \`x?\`, so port a predicate whose
bare camel name is taken as \`is*\` (or the quoted literal). A \`has*\` spelling is
a candidate only for a bare predicate Rails itself aliases to a \`has_*?\` method
(${hasPredicates}); a blanket \`has*\` would collide with a sibling \`has_*?\`, as
\`encrypted_attributes?\` does with \`has_encrypted_attributes?\`. A predicate whose
subject is a plural noun also gets \`has*\` (${pluralPredicates}). Leading underscores and runs of underscores collapse like a single
underscore (\`visit__regexp\` → \`visitRegexp\`), and underscore-before-capital
collapses too (\`visit_Arel_Nodes_X\` → \`visitArelNodesX\`).

Private-helper details: every candidate above additionally offers its
\`_\`-prefixed spelling as a LAST candidate (\`convert_value_to_parameters\` →
\`_convertValueToParameters\`). trails prefixes a private helper with \`_\` to keep
it off the public surface — the convention \`packages/parity/eslint/rails-private-methods.json\`
is generated from — so a Ruby private method legitimately ports underscored.
Being last, it never moves an existing pairing. \`parity:api:extra\` and the
naming-shape label accept it only where the paired Ruby method is private: a
public Ruby \`foo\` does not credit an invented \`_foo\` (RFC 0208). The fixed JS spellings
(\`constructor\`, \`toString\`, \`toJSON\`, \`toSql\`, \`negate\`) are excluded: those
are language-mandated names, not helper names.

Setter-form details: a Ruby \`name=\` writer matches the bare camel accessor
first, and \`set#{Name}\` second. The \`set*\` fallback covers writers whose Rails
body blocks on I/O — \`has_one\`'s \`#{name}=\` removes and persists the displaced
target inline — which a synchronous JS property setter cannot express. There the
promise-returning \`setAccount\` **is** the port of \`account=\`. Both spellings are
supported and both score as the port — the candidate list is a fallback chain, not
a migration: a sync accessor alone still matches, as it always did.
Underscore-prefixed
writers (\`_reflections=\`) are \`class_attribute\` storage slots, never blocking
writers, so they get no \`set*\` candidate. The ordering flips when the Ruby
surface defines the matching *reader* too (\`beginning_of_week\` alongside
\`beginning_of_week=\`): the reader has claimed the bare camel name, so the writer
is offered \`set#{Name}\` first — unless Ruby also defines \`set_#{base}\`, whose
own port already owns that spelling.

Name-collision details: a Ruby method whose name is also a JS **property**
keeps its Rails name and stays a method — \`CollectionProxy#length\`
(\`activerecord/lib/active_record/associations/collection_proxy.rb:786-795\`) is
\`length()\`, not a \`length\` getter, because loading the target is asynchronous
in trails and a property cannot await. Ruby has no property/method ambiguity,
so \`person.pets.length\` counts there while \`collection.length\` here reads the
METHOD. The delegated \`length\` therefore refuses primitive coercion
(\`relation/delegation.ts\`): \`collection.length > 0\` and
\`\${collection.length}\` throw rather than silently reading \`NaN\` or the
function source. Write \`await collection.length()\`, or
\`await collection.size()\` for Rails' \`size\`.

## Operators

These Ruby operator methods have no parity:api counterpart (map them to named
methods like \`get()\`/\`set()\` as the surrounding code does):

${operatorList}

The named spelling a given class picked is pinned per Ruby fqn in
\`OPERATOR_SPELLING_BY_FQN\` (\`packages/parity/lib/api-compare/operator-order-spelling.ts\`) —
\`Arel::Math#*\` is \`multiply\`, \`Arel::Table#[]\` is \`get\`. Both the method-ORDER
manifest and \`parity:api:extra\` resolve operators through that table, so a
ported operator sorts into its Rails slot and does not read as extra surface.
The pin is per-class on purpose: \`<<\` is \`bitwiseShiftLeft\` on \`Arel::Math\` and
means _append_ on the collectors, so a global entry would mis-credit them.

## Reserved-word locals

A Ruby local, parameter, or kwarg binding whose name is a JS reserved word
(\`throw\`, \`default\`, \`class\`, …; \`JS_RESERVED_WORDS\`) cannot be a TS
binding name. It is ported with a trailing underscore: \`translate(key = nil,
throw: false, …)\` (\`i18n.rb:212\`) destructures \`{ throw: throw_ = false }\`
and passes \`throw_\` on. \`parity:api:calls:args\` reads \`throw_\` as Ruby
\`throw\`. Any other spelling (\`throwOption\`) is a
rename the gate reports.

## Token renames

Applied to every identifier before camelization (and the equivalent applies to
file paths). A token is renamed when it starts the identifier or follows an
underscore, and ends at an underscore, the end, or the next capital — so
\`ERBUtilTest\` is \`TSEUtilTest\` and \`erb_util\` is \`tseUtil\`, while
\`verb_name\` and \`Herbert\` are left alone. There is no \`erb\` anywhere in
trails:

| Ruby token | trails token |
| ---------- | ------------ |
${renameRows}

Test names are not an exception. Rails'
\`test "ERB::Util.html_escape should escape unsafe characters"\`
(\`activesupport/test/core_ext/string_ext_test.rb:1086\`) is
\`it("TSE::Util.html_escape should escape unsafe characters")\` in
\`core-ext/string-ext.test.ts\`. It still credits: \`normalizeErb\` in
\`packages/parity/lib/test-compare/compare.ts\` applies this table to both sides of the
comparison, so the Ruby name and the TSE-spelled trails name normalize to the
same key. \`ERB\` survives in trails only where the text quotes the Ruby side —
a JSDoc \`Mirrors:\` line naming \`ERB::Util\`, a Rails path like
\`core_ext/erb/util.rb\`, or fixtures-compare's statuses for Rails YAML that
genuinely is ERB.

## File paths

Ruby \`foo_bar.rb\` → \`foo-bar.ts\` (kebab-case), with these path-segment aliases
applied first (trails railties are not \`Rails::Railtie\` subclasses):

| Ruby segment | trails segment |
| ------------ | -------------- |
${pathAliasRows}

Rails nests each command one directory deep and suffixes the file; trails
flattens both segments onto one file, so
\`commands/<dir>/<dir>_command.rb\` → \`commands/<dir kebab-cased>.ts\`
(\`commands/unused_routes/unused_routes_command.rb\` →
\`commands/unused-routes.ts\`). The directory and the file's stem must agree;
anything else takes the plain kebab-case rule.

## Skipped methods

parity:api never expects a TS counterpart for these Ruby methods:

${skipSections}

## Scoped skipped methods

parity:api skips these Ruby methods, but only within the listed files — they
have a real TS surface elsewhere, so the skip is file-scoped to avoid silencing
a genuine gap:

${scopedSkipSections}

## Ruby-only classes

parity:api expects no TS counterpart for these Ruby classes at all — neither
their methods nor their place in the inheritance chain. Each one only papers
over a gap in the Ruby standard library that JavaScript does not have:

${rubyOnlyClassSections}

## Arity overrides

The advisory arity check (arity.ts) suppresses these Ruby methods — their
positional-arg ranges diverge from the TS port for a documented reason (a Ruby
alias/delegate the extractor reads as zero-arg, a porting-pattern artifact),
not a real signature gap:

${arityOverrideSections}
`;
}
