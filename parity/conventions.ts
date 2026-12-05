import type {
  ArityOverrideGroup,
  RubyFileTsOverrideGroup,
  RubyOnlyClass,
  ScopedSkipGroup,
  SkipGroup,
} from "@blazetrails/parity/config";

export const RUBY_FILE_TS_OVERRIDE_GROUPS: RubyFileTsOverrideGroup[] = [
  {
    reason:
      "The TS file's name or directory differs from the Ruby one: an engine's app/ layout, a renamed gem entry file, or a module folded into the file trails ports it with.",
    files: {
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
      "turbo-rails:streams/action_broadcast_job.rb":
        "app/jobs/turbo/streams/action-broadcast-job.ts",
      "turbo-rails:streams/broadcast_job.rb": "app/jobs/turbo/streams/broadcast-job.ts",
      "turbo-rails:streams/broadcast_stream_job.rb":
        "app/jobs/turbo/streams/broadcast-stream-job.ts",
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
      "actionmailbox:inbound_email/routable.rb":
        "app/models/action-mailbox/inbound-email/routable.ts",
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
      "activestorage:disable_session.rb":
        "app/controllers/concerns/active-storage/disable-session.ts",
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
    },
  },
  {
    reason:
      "Real ports that live under a different file name than the Ruby one, found by triaging the buckets #6414 un-hid (RFC 0072). Without these the members read as missing while the TS file next door defines them.",
    files: {
      "activesupport:core_ext/string/inflections.rb": "inflector.ts",
    },
  },
  {
    reason:
      "Same reopening shape: this file reopens `class Integer` first, so its bucket owns all of Integer's core_ext surface \u2014 `ordinalize`/`ordinal` here plus `multiple_of?` (multiple.rb) and `months`/`years` (time.rb). trails splits those across `inflector.ts` and `duration.ts`, so the barrel is the only file that holds the whole bucket.",
    files: {
      "activesupport:core_ext/integer/inflections.rb": "index.ts",
    },
  },
  {
    reason:
      "The i18n gem's umbrella file (`lib/i18n.rb`, scanned one level above libPath) is where `I18n::Base` itself is defined, so unlike Rails' umbrella files it owns real surface. trails ports it to `src/i18n.ts`; without this the default rule would expect `../i18n.ts`, outside src.",
    files: {
      "i18n:../i18n.rb": "i18n.ts",
      "msgpack:../msgpack.rb": "msgpack.ts",
      "pg:../pg.rb": "pg.ts",
      "chronic:../chronic.rb": "chronic.ts",
      "et-orbi:../et-orbi.rb": "et-orbi.ts",
    },
  },
  {
    reason:
      "`interpolate/ruby.rb` reopens `module I18n`, which `backend/cache.rb` defines first \u2014 so without an entry here its `interpolate` / `interpolate_hash` are measured against `backend/cache.ts` and, since cache.rb is unported, drop out of accounting entirely.",
    files: {
      "i18n:interpolate/ruby.rb": "interpolate/ruby.ts",
    },
  },
  {
    reason:
      "`encryption.rb` defines `module Cipher` (encryption.rb:22, `autoload` aside) before `encryption/cipher.rb` reopens it with the whole class-method surface, so all six land in the `encryption.rb` bucket and read as missing.",
    files: {
      "activerecord:encryption/cipher.rb": "encryption/cipher.ts",
    },
  },
  {
    reason:
      "`GlobalID` is first defined by `fixture_set.rb`'s reopening, so the class's entire surface \u2014 every method in `global_id.rb` itself \u2014 buckets there.",
    files: {
      "globalid:global_id.rb": "global-id.ts",
    },
  },
  {
    reason:
      "`validations.rb` opens `Validations::ClassMethods` first, so `validates`, `validates!` and their two private helpers bucket under it. trails keeps all four in the file whose name Rails gives them.",
    files: {
      "activemodel:validations/validates.rb": "validations/validates.ts",
    },
  },
  {
    reason:
      "Likewise `HelperMethods`, whose first definition Rails puts in `validations/absence.rb`; trails keeps the module in the file whose name Rails gives it, which is what the kebab-case rule already produces.",
    files: {
      "activemodel:validations/helper_methods.rb": "validations/helper-methods.ts",
    },
  },
  {
    reason:
      "`ARTest` is defined by `config.rb` first; `connection.rb` reopens it for the three connection helpers, which trails ports to `support/connection.ts`.",
    files: {
      "activerecord-test-support:connection.rb": "connection.ts",
    },
  },
  {
    reason:
      "`Time`, `Date` and `DateTime` are each first reopened by a different core_ext file \u2014 `object/blank.rb:186`, `date/acts_like.rb:5` and `date_time/acts_like.rb:6` \u2014 so the three `calculations.rb` reopenings (`time/calculations.rb:11`, `date/calculations.rb:10`, `date_time/calculations.rb:5`) contribute 129 methods to buckets named after files that define none of them. Each has its own receiver and its own file at the path the default rule already produces, and the three entries below are what split those buckets off the first reopenings. `ActiveSupport::JSON` is defined by `json/decoding.rb:12` first, so the module's whole singleton surface \u2014 `encode`/`dump` from `json/encoding.rb:16-43` included \u2014 buckets there. trails splits the two Ruby modules the way Rails documents them: `ActiveSupport::JSON` on `json.ts`, `ActiveSupport::JSON::Encoding` on `json/encoding.ts`.",
    files: {
      "activesupport:json/decoding.rb": "json.ts",
    },
  },
  {
    reason:
      "The `Time` arm is the reopening of `Time` itself, ported onto trails' `Time` (`packages/date/lib/time.ts`) by the mixin idiom, so it has its own file; the entry splits the bucket off `object/blank.rb` (Time's first reopening).",
    files: {
      "activesupport:core_ext/time/calculations.rb": "core-ext/time/calculations.ts",
    },
  },
  {
    reason:
      "The `Date` arm widens through `in_time_zone` before delegating to the `Time` arm (`date/calculations.rb:55-87`), so it has its own receiver \u2014 `Temporal.PlainDate` \u2014 and its own file. The entry is what splits the bucket off `date/acts_like.rb` (Date's first reopening); the path it names is the one the default rule would produce anyway.",
    files: {
      "activesupport:core_ext/date/calculations.rb": "core-ext/date/calculations.ts",
    },
  },
  {
    reason:
      "The `DateTime` arm answers a DateTime \u2014 a civil date at an offset \u2014 where the `Time` arm answers an instant, so it has its own receiver (`Temporal.PlainDateTime | Temporal.ZonedDateTime`) and its own file. As with the `Date` entry above, the path it names is the one the default rule would produce anyway; the entry is what splits the bucket off `date_time/acts_like.rb` (DateTime's first reopening).",
    files: {
      "activesupport:core_ext/date_time/calculations.rb": "core-ext/date-time/calculations.ts",
    },
  },
  {
    reason:
      "The activesupport `core_ext/*` reopenings. Ruby splits one class's extensions across a file per concern and reopens the class in each; the extractor stamps the entity with whichever reopening came first (`object/blank.rb` for String, `object/duplicable.rb` for Hash, \u2026), so every other file's methods are measured against a TS counterpart that defines none of them. trails collapses each class's core_ext surface into one module \u2014 `hash-utils.ts`, `string-utils.ts`, `module-ext.ts` \u2014 so the mapping is many Ruby files to the one TS file, the same shape as `inflector.ts` above.",
    files: {
      "activesupport:core_ext/hash/keys.rb": "hash-utils.ts",
      "activesupport:core_ext/hash/reverse_merge.rb": "hash-utils.ts",
      "activesupport:core_ext/hash/deep_transform_values.rb": "hash-utils.ts",
      "activesupport:core_ext/object/deep_dup.rb": "hash-utils.ts",
    },
  },
  {
    reason:
      "`to_query` is defined on Object, Array and Hash by this one file; trails carries all three arms on the hash helpers.",
    files: {
      "activesupport:core_ext/object/to_query.rb": "hash-utils.ts",
    },
  },
  {
    reason:
      "`json.rb` reopens ~25 classes to define `as_json` on each, but `Object`, `Time`, `Hash` and friends are all first opened by another core_ext file, so their `as_json` buckets there and is measured against a TS counterpart that has none. `Object#as_json`'s landed on `index.ts` \u2014 the barrel the misplaced-file cluster picks for `object/acts_like.rb` \u2014 where it paired with `TimeWithZone#asJson`. The entry gives json.rb its own bucket, so every arm is measured against the file trails actually ports them to.",
    files: {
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
    },
  },
  {
    reason:
      "Range keeps Rails' per-concern file layout in trails, so these map by the default rule \u2014 but Range's home bucket is `core_ext/range/each.rb`, so the reopening still needs the entry.",
    files: {
      "activesupport:core_ext/range/overlap.rb": "core-ext/range/overlap.ts",
    },
  },
  {
    reason:
      "The conversions cluster. Each reopening has its own receiver and its own file, at the path the default rule already produces: `Time#to_fs` and `Date#to_fs` are two different Ruby methods and can only both be ported once they no longer share one TS file.",
    files: {
      "activesupport:core_ext/time/conversions.rb": "core-ext/time/conversions.ts",
      "activesupport:core_ext/date/conversions.rb": "core-ext/date/conversions.ts",
    },
  },
  {
    reason:
      "The DateTime arm reads the receiver's own `offset` and Julian day rather than an instant, so it sits on the DateTime receiver next to `date_time/calculations.rb`'s members, at the path the default rule already produces.",
    files: {
      "activesupport:core_ext/date_time/conversions.rb": "core-ext/date-time/conversions.ts",
      "activesupport:core_ext/time/compatibility.rb": "core-ext/time/compatibility.ts",
      "activesupport:core_ext/date_time/compatibility.rb": "core-ext/date-time/compatibility.ts",
    },
  },
  {
    reason:
      "`date_time/acts_like.rb:6` is DateTime's FIRST reopening, so the whole `DateTime` bucket \u2014 `preserve_timezone` and `utc_to_local_returns_utc_offset_times`, which `DateAndTime::Compatibility` mixes in from `date_and_time/compatibility.rb` \u2014 is stamped with this file's name, which defines neither. trails carries that pair on the one `DateAndTime::Compatibility` module, so the bucket is measured there. (The two `acts_like_*?` markers the file really does define are skipped below.)",
    files: {
      "activesupport:core_ext/date_time/acts_like.rb": "core-ext/date-and-time/compatibility.ts",
      "activesupport:core_ext/time/acts_like.rb": "time-ext.ts",
    },
  },
  {
    reason:
      "The String arm is its own file: `String#to_time` / `#to_date` are `time-ext.ts`'s `Time` names on a different receiver, so pointing the bucket here masked the String ports behind the Time ones.",
    files: {
      "activesupport:core_ext/string/conversions.rb": "core-ext/string/conversions.ts",
      "activesupport:core_ext/string/zones.rb": "core-ext/string/zones.ts",
      "activesupport:core_ext/time/zones.rb": "time-zone-config.ts",
      "activesupport:core_ext/numeric/time.rb": "duration.ts",
      "activesupport:core_ext/integer/time.rb": "duration.ts",
      "activesupport:core_ext/date/blank.rb": "core-ext/object/blank.ts",
      "activesupport:core_ext/date_time/blank.rb": "core-ext/object/blank.ts",
      "activesupport:core_ext/pathname/blank.rb": "core-ext/object/blank.ts",
    },
  },
  {
    reason:
      "slice.rb's two methods (`slice!`, `extract!`) moved out of the collapsed `hash-utils.ts` onto Rails' own file layout by #6468 / #6499, so the reopening bucket follows them; the path is the one the default rule produces anyway. (`Hash#slice` itself is core Ruby, not this file.)",
    files: {
      "activesupport:core_ext/hash/slice.rb": "core-ext/hash/slice.ts",
      "activesupport:core_ext/hash/except.rb": "hash-utils.ts",
      "activesupport:core_ext/hash/deep_merge.rb": "hash-utils.ts",
      "activesupport:core_ext/string/exclude.rb": "string-utils.ts",
      "activesupport:core_ext/object/with.rb": "core-ext/object/with.ts",
      "activesupport:core_ext/class/subclasses.rb": "module-ext.ts",
      "activesupport:core_ext/module/redefine_method.rb": "class-attribute.ts",
    },
  },
  {
    reason:
      "`class_attribute` and the `redefine_method` / `redefine_singleton_method` it generates with live in one file here, so the reopening follows redefine_method.rb's entry above rather than claiming its own path.",
    files: {
      "activesupport:core_ext/class/attribute.rb": "class-attribute.ts",
      "activesupport:inflector/transliterate.rb": "transliterate.ts",
    },
  },
  {
    reason:
      "ARTest's `expand_config` is typed on `NamedConnection` and `ARUNIT_ENTRY_NAMES`, both declared in connection.ts, which already imports from config.ts \u2014 porting it to config.ts would CREATE an import cycle.",
    files: {
      "activerecord-test-support:config.rb": "connection.ts",
      "actionview:dependency_tracker/ruby_tracker.rb": "dependency-tracker/tse-tracker.ts",
      "trailties:generators/channel/channel_generator.rb":
        "generators/trails/channel/channel-generator.ts",
      "trailties:generators/job/job_generator.rb": "generators/trails/job/job-generator.ts",
      "trailties:generators/mailer/mailer_generator.rb":
        "generators/trails/mailer/mailer-generator.ts",
      "trailties:generators/test_unit/channel_generator.rb":
        "generators/test-unit/channel/channel-generator.ts",
    },
  },
];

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
    reason:
      "`GeneratedRelationMethods#generate_method` (relation/delegation.rb:66-85) " +
      "`module_eval`s a delegator per scope onto a module every Relation subclass " +
      "includes. trails generates none: a delegated class method answers through " +
      "the Relation Proxy's miss path (RFC 0266, question 2, option C, CLAUDE.md " +
      '"Many includers: no list"). PERMANENT.',
    names: ["generate_method"],
    rubyFiles: ["relation/delegation.rb"],
  },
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

export const TOKEN_RENAMES: Record<string, string> = {
  erb: "tse",
  rb: "js",
  ERB: "TSE",
  Erb: "Tse",
  irb: "tsrepl",
  IRB: "TSREPL",
  Irb: "Tsrepl",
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
