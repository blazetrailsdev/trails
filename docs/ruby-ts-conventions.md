# Ruby → TypeScript naming conventions

<!-- GENERATED FILE — do not edit by hand.
     Regenerate with `pnpm parity:api:conventions`. The source of truth is
     `explainConventions()` in packages/parity/lib/conventions.ts; CI runs
     `tsx packages/parity/lib/conventions-doc.ts --check` and fails if this
     file drifts from it. -->

These are the exact rules `parity:api` uses to match a Ruby method or file to
its trails TypeScript counterpart. Follow them when porting Rails code so the
comparison credits your implementation.

## Method names

The Example column shows the TS **symbol name(s)** parity:api looks for (it
matches the first candidate present in the target file), not a call expression.

| Ruby                                                                                                                                                                                                                                                                                                                                                   | TypeScript                                                              | Example                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `predicate?` (bare)                                                                                                                                                                                                                                                                                                                                    | `is*` prefix, then camel                                                | `valid?` → `isValid` or `valid` or `_isValid` or `_valid`                                                                                                                   |
| `key?` / `value?`                                                                                                                                                                                                                                                                                                                                      | `is*` / camel / the `has*` spelling of the `has_*?` Rails aliases it to | `value?` → `isValue` or `value` or `hasValue` or `_isValue` or `_value` or `_hasValue`                                                                                      |
| `active_connections?` / `active_workers?` / `any_changes?` / `attachments?` / `database_tasks?` / `default_scopes?` / `duplicates?` / `eligible_waiters?` / `grouped_choices?` / `many_workers?` / `nested_attributes?` / `prepared_statements?` / `record_timestamps?` / `resources?` / `routes?` / `saved_changes?` / `scope_attributes?` / `seeds?` | `is*` / camel / `has*` (plural-noun subject)                            | `active_connections?` → `isActiveConnections` or `activeConnections` or `hasActiveConnections` or `_isActiveConnections` or `_activeConnections` or `_hasActiveConnections` |
| `is_*?`                                                                                                                                                                                                                                                                                                                                                | camel form (no doubled `isIs*`)                                         | `is_number?` → `isNumber` or `_isNumber`                                                                                                                                    |
| `has_*?` / `supports_*?` / `can_*?` / `should_*?` / `needs_*?` / `includes_*?` / `responds_*?` / `allows_*?` / `uses_*?` / `may_*?`                                                                                                                                                                                                                    | camel form + `is*` fallback                                             | `has_attribute?` → `hasAttribute` or `isHasAttribute` or `_hasAttribute` or `_isHasAttribute`                                                                               |
| `include?` / `member?` / `exclude?`                                                                                                                                                                                                                                                                                                                    | `is*` / camel / native JS spelling                                      | `include?` → `isInclude` or `include` or `includes` or `_isInclude` or `_include` or `_includes`                                                                            |
| `name!` (bang)                                                                                                                                                                                                                                                                                                                                         | `*Bang` suffix                                                          | `save!` → `saveBang` or `_saveBang`                                                                                                                                         |
| `name=` (setter)                                                                                                                                                                                                                                                                                                                                       | bare camel name, `set*` fallback                                        | `table_name=` → `tableName` or `setTableName` or `_tableName` or `_setTableName`                                                                                            |
| `initialize` / `new`                                                                                                                                                                                                                                                                                                                                   | `constructor`                                                           | `initialize` → `constructor`                                                                                                                                                |
| `to_s` / `to_str`                                                                                                                                                                                                                                                                                                                                      | `toString`                                                              | `to_s` → `toString`                                                                                                                                                         |
| `to_json`                                                                                                                                                                                                                                                                                                                                              | `toJSON`                                                                | `to_json` → `toJSON`                                                                                                                                                        |
| `to_sql`                                                                                                                                                                                                                                                                                                                                               | `toSql`                                                                 | `to_sql` → `toSql`                                                                                                                                                          |
| `-@` (unary minus)                                                                                                                                                                                                                                                                                                                                     | `negate`                                                                | `-@` → `negate`                                                                                                                                                             |
| everything else                                                                                                                                                                                                                                                                                                                                        | `snake_case` → `camelCase`                                              | `has_many` → `hasMany` or `_hasMany`                                                                                                                                        |

Constructor details: a class's own `self.new` is the constructor, as
`initialize` is: Ruby's `Klass.new` and JS's `new Klass` are one operation
(`ActiveSupport::TimeZone.new`, `values/time_zone.rb:216`, beside
`#initialize` at `:301`). Where a class defines both, the call gates compare
the constructor against `new` then `initialize`, with `new`'s `super` spent
on `initialize`. A `ClassMethods#new` in the class's own Ruby file pairs the
same way. A module's `initialize`, or a `ClassMethods#new`, defined in another
Ruby file is matched through the `@inlinedFrom` tag on the constructor it is
inlined into (RFC 0188), and a module method whose body calls `super` through
the tag on the includer's method of the same name (RFC 0197).

Any other `new`, an instance method or a module's own `self.new`, maps to
`constructor` only when its Ruby file does NOT also define `initialize`.
Beside `initialize` (`ActionController::Renderer#new`, `renderer.rb:72`,
next to `#initialize` at `:111`) it WRAPS the constructor, so it is a second
Ruby member, not a second spelling of the same one.

Predicate-form details: a predicate whose Ruby file ALSO defines the bare name
(`Logger#debug` next to `Logger#debug?`) offers the QUOTED LITERAL spelling
first — `get "debug?"` — because its camel candidate names the sibling, not the
predicate. `is_*?` collapses to a single camel candidate so trails can't
land the redundant doubled `isIsNumber`. Already-predicate prefixes keep the
`is*` fallback because the disambiguating alias is sometimes needed when the bare
name collides with a macro (e.g. `isHasOne()` alongside the `Model.hasOne`
declaration). A `Q` suffix (`activeConnectionsQ`) is never a
candidate: `xQ` is not a trails spelling of `x?`, so port a predicate whose
bare camel name is taken as `is*` (or the quoted literal). A `has*` spelling is
a candidate only for a bare predicate Rails itself aliases to a `has_*?` method
(`key?` / `value?`); a blanket `has*` would collide with a sibling `has_*?`, as
`encrypted_attributes?` does with `has_encrypted_attributes?`. A predicate whose
subject is a plural noun also gets `has*` (`active_connections?` / `active_workers?` / `any_changes?` / `attachments?` / `database_tasks?` / `default_scopes?` / `duplicates?` / `eligible_waiters?` / `grouped_choices?` / `many_workers?` / `nested_attributes?` / `prepared_statements?` / `record_timestamps?` / `resources?` / `routes?` / `saved_changes?` / `scope_attributes?` / `seeds?`). Leading underscores and runs of underscores collapse like a single
underscore (`visit__regexp` → `visitRegexp`), and underscore-before-capital
collapses too (`visit_Arel_Nodes_X` → `visitArelNodesX`).

Private-helper details: every candidate above additionally offers its
`_`-prefixed spelling as a LAST candidate (`convert_value_to_parameters` →
`_convertValueToParameters`). trails prefixes a private helper with `_` to keep
it off the public surface — the convention `packages/parity/eslint/rails-private-methods.json`
is generated from — so a Ruby private method legitimately ports underscored.
Being last, it never moves an existing pairing. `parity:api:extra` and the
naming-shape label accept it only where the paired Ruby method is private: a
public Ruby `foo` does not credit an invented `_foo` (RFC 0208). The fixed JS spellings
(`constructor`, `toString`, `toJSON`, `toSql`, `negate`) are excluded: those
are language-mandated names, not helper names.

Setter-form details: a Ruby `name=` writer matches the bare camel accessor
first, and `set#{Name}` second. The `set*` fallback covers writers whose Rails
body blocks on I/O — `has_one`'s `#{name}=` removes and persists the displaced
target inline — which a synchronous JS property setter cannot express. There the
promise-returning `setAccount` **is** the port of `account=`. Both spellings are
supported and both score as the port — the candidate list is a fallback chain, not
a migration: a sync accessor alone still matches, as it always did.
Underscore-prefixed
writers (`_reflections=`) are `class_attribute` storage slots, never blocking
writers, so they get no `set*` candidate. The ordering flips when the Ruby
surface defines the matching _reader_ too (`beginning_of_week` alongside
`beginning_of_week=`): the reader has claimed the bare camel name, so the writer
is offered `set#{Name}` first — unless Ruby also defines `set_#{base}`, whose
own port already owns that spelling.

`attribute=` also matches the quoted Ruby name: `def attribute=(attr_name, value)`
takes two arguments, and a JS setter takes one.

Name-collision details: a Ruby method whose name is also a JS **property**
keeps its Rails name and stays a method — `CollectionProxy#length`
(`activerecord/lib/active_record/associations/collection_proxy.rb:786-795`) is
`length()`, not a `length` getter, because loading the target is asynchronous
in trails and a property cannot await. Ruby has no property/method ambiguity,
so `person.pets.length` counts there while `collection.length` here reads the
METHOD. The delegated `length` therefore refuses primitive coercion
(`relation/delegation.ts`): `collection.length > 0` and
`${collection.length}` throw rather than silently reading `NaN` or the
function source. Write `await collection.length()`, or
`await collection.size()` for Rails' `size`.

## Operators

These Ruby operator methods have no parity:api counterpart (map them to named
methods like `get()`/`set()` as the surrounding code does):

`[]`, `[]=`, `==`, `===`, `!=`, `<=>`, `<`, `<=`, `>`, `>=`, `+`, `-`, `*`, `/`, `%`, `&`, `|`, `^`, `~`, `!`, `!~`, `=~`, `>>`, `<<`, `~@`

The named spelling a given class picked is pinned per Ruby fqn in
`OPERATOR_SPELLING_BY_FQN` (`packages/parity/lib/api-compare/operator-order-spelling.ts`) —
`Arel::Math#*` is `multiply`, `Arel::Table#[]` is `get`. Both the method-ORDER
manifest and `parity:api:extra` resolve operators through that table, so a
ported operator sorts into its Rails slot and does not read as extra surface.
The pin is per-class on purpose: `<<` is `bitwiseShiftLeft` on `Arel::Math` and
means _append_ on the collectors, so a global entry would mis-credit them.

## Reserved-word locals

A Ruby local, parameter, or kwarg binding whose name is a JS reserved word
(`throw`, `default`, `class`, …; `JS_RESERVED_WORDS`) cannot be a TS
binding name. It is ported with a trailing underscore: `translate(key = nil,
throw: false, …)` (`i18n.rb:212`) destructures `{ throw: throw_ = false }`
and passes `throw_` on. `parity:api:calls:args` reads `throw_` as Ruby
`throw`. Any other spelling (`throwOption`) is a
rename the gate reports.

## Token renames

Applied to every identifier before camelization (and the equivalent applies to
file paths). A token is renamed when it starts the identifier or follows an
underscore, and ends at an underscore, the end, or the next capital — so
`ERBUtilTest` is `TSEUtilTest` and `erb_util` is `tseUtil`, while
`verb_name` and `Herbert` are left alone. There is no `erb` anywhere in
trails:

| Ruby token  | trails token |
| ----------- | ------------ |
| `erb`       | `tse`        |
| `rb`        | `js`         |
| `ERB`       | `TSE`        |
| `Erb`       | `Tse`        |
| `irb`       | `tsrepl`     |
| `IRB`       | `TSREPL`     |
| `Irb`       | `Tsrepl`     |
| `rubocop`   | `eslint`     |
| `RuboCop`   | `ESLint`     |
| `Rubocop`   | `Eslint`     |
| `capybara`  | `vitest`     |
| `Capybara`  | `Vitest`     |
| `yarn`      | `pnpm`       |
| `Yarn`      | `Pnpm`       |
| `rails`     | `trails`     |
| `Rails`     | `Trails`     |
| `RAILS`     | `TRAILS`     |
| `ViteRuby`  | `ViteAssets` |
| `ViteRails` | `ViteTrails` |

Test names are not an exception. Rails'
`test "ERB::Util.html_escape should escape unsafe characters"`
(`activesupport/test/core_ext/string_ext_test.rb:1086`) is
`it("TSE::Util.html_escape should escape unsafe characters")` in
`core-ext/string-ext.test.ts`. It still credits: `normalizeErb` in
`packages/parity/lib/test-compare/compare.ts` applies this table to both sides of the
comparison, so the Ruby name and the TSE-spelled trails name normalize to the
same key. `ERB` survives in trails only where the text quotes the Ruby side —
a JSDoc `Mirrors:` line naming `ERB::Util`, a Rails path like
`core_ext/erb/util.rb`, or fixtures-compare's statuses for Rails YAML that
genuinely is ERB.

## File paths

Ruby `foo_bar.rb` → `foo-bar.ts` (kebab-case), with these path-segment aliases
applied first (trails railties are not `Rails::Railtie` subclasses):

| Ruby segment | trails segment |
| ------------ | -------------- |
| `yarn`       | `pnpm`         |
| `railtie`    | `trailtie`     |
| `railties`   | `trailties`    |

Rails nests each command one directory deep and suffixes the file; trails
flattens both segments onto one file, so
`commands/<dir>/<dir>_command.rb` → `commands/<dir kebab-cased>.ts`
(`commands/unused_routes/unused_routes_command.rb` →
`commands/unused-routes.ts`). The directory and the file's stem must agree;
anything else takes the plain kebab-case rule.

### Framework railties

A framework's railtie is ported in `@blazetrails/trailties`, because the
framework's own package cannot depend on it. The Ruby extractor records the
file under `trailties` with its framework directory (`railtiePaths` in
vendor/sources.ts), and it maps to `trailties/<framework>.ts`:

| Ruby file                                  | TS file                          |
| ------------------------------------------ | -------------------------------- |
| `trailties:action_controller/railtie.rb`   | `trailties/action-controller.ts` |
| `trailties:action_dispatch/railtie.rb`     | `trailties/action-dispatch.ts`   |
| `trailties:action_mailer/railtie.rb`       | `trailties/action-mailer.ts`     |
| `trailties:action_view/railtie.rb`         | `trailties/action-view.ts`       |
| `trailties:active_job/railtie.rb`          | `trailties/active-job.ts`        |
| `trailties:active_model/railtie.rb`        | `trailties/active-model.ts`      |
| `trailties:active_record/railtie.rb`       | `trailties/active-record.ts`     |
| `trailties:active_support/railtie.rb`      | `trailties/active-support.ts`    |
| `trailties:global_id/railtie.rb`           | `trailties/global-id.ts`         |
| `trailties:active_support/i18n_railtie.rb` | `trailties/i18n.ts`              |

## Skipped methods

parity:api never expects a TS counterpart for these Ruby methods:

- PERMANENT: `Object#class` is JS's `constructor`, which every object answers, and a class body cannot define a second member of that name.
  - `class`
- Ruby core object methods outside `PROTOCOL_DEFINITION_NAMES`: identity (`object_id`, `equal?`), reflection (`instance_of?`, `instance_variable_get` / `instance_variable_set` / `instance_variables`), dispatch (`tap`, `yield_self`), numeric coercion (`to_i`, `to_f`, `to_r`, `to_c`), and `clone`.
  - `clone`, `object_id`, `tap`, `yield_self`, `instance_of?`, `equal?`, `instance_variable_get`, `instance_variable_set`, `instance_variables`, `to_i`, `to_f`, `to_r`, `to_c`
- PERMANENT: dispatch by name and visibility reflection. trails has no runtime visibility, so `send` / `public_send` dispatch alike and the `*_methods` / `*_method_defined?` readers have no fact to report (docs/porting/visibility.md § "Method visibility is compile-time only"). A dispatch with a literal name is spelled as the direct member call (docs/porting/dispatch.md § "A dispatch by name is spelled directly").
  - `send`, `public_send`, `public_method_defined?`, `private_method_defined?`, `protected_method_defined?`, `public_methods`, `private_methods`, `protected_methods`, `public_instance_methods`, `public_instance_method`
- Scored per definition in `PROTOCOL_DEFINITION_ENROLLED_PACKAGES`, and skipped elsewhere only until that package's burndown story enrolls it (RFC 0156): these translate directly, so a Ruby file defining one expects it in the mirroring TS file.
  - `inspect`, `pretty_print`, `dup`, `initialize_copy`, `initialize_dup`, `encode_with`, `init_with`, `to_a`, `to_h`, `to_hash`
- PERMANENT: not scored by name. JS spells `is_a?` as `instanceof`, customised by `static [Symbol.hasInstance]` on the class tested AGAINST, so `TimeWithZone#is_a?(Time)` ports as a hook on `Time`. A same-named `isA` is judged against its Rails body per class (docs/porting/dispatch.md § "Ruby protocol methods with a different JS mechanism").
  - `is_a?`, `kind_of?`
- Scored per definition in `HOOK_DEFINITION_ENROLLED_PACKAGES`, and skipped elsewhere only until that package's story enrolls it. The JS mechanism is a `Proxy` trap that asks `methodMissing` / `respondToMissing`, and `respond_to?` is `rbObjRespondTo`, a function; `in` sees no name a `respond_to_missing?` answers (docs/porting/dispatch.md § "Ruby protocol methods with a different JS mechanism", which lists every Rails definer).
  - `method_missing`, `respond_to_missing?`, `respond_to?`
- Ruby module lifecycle hooks, scored per definition in `HOOK_DEFINITION_ENROLLED_PACKAGES`, and skipped elsewhere only until that package's story enrolls it. `included`, `extended` and `inherited` port as the symbol-keyed `[included]`, `[extended]` and `[inherited]` members (docs/porting/modules.md); a string-named one is drift.
  - `extended`, `included`, `inherited`, `append_features`, `prepend_features`
- Ruby object hooks — no TypeScript equivalent.
  - `singleton_method_added`
- Ruby constant-resolution hook — the VM calls it when a constant name misses. JS resolves nothing at runtime by name, so there is no slot for it.
  - `const_missing`
- CheckPending helpers — depend on Rails.root, system("bin/rails ..."), and the ActiveRecord::Tasks infrastructure that has no JS equivalent.
  - `any_schema_needs_update?`, `db_configs_in_current_env`, `load_schema!`

## Scoped skipped methods

parity:api skips these Ruby methods, but only within the listed files — they
have a real TS surface elsewhere, so the skip is file-scoped to avoid silencing
a genuine gap:

- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `version_string`, `make_shareable`, `warn`, `require_bigdecimal_without_warning`, `init_openssl`, `init_ssl`, `isthreadsafe` (only in: `../pg.rb`, `pg.rb`)
- `ActiveModel::API#initialize` (api.rb:78-81) is an `initialize` on a Concern, so in Ruby it joins the _host's_ constructor chain via `super` when a class does `include ActiveModel::API`. TypeScript has no expression for that: `include()` (packages/ruby-compat/lib/include.ts) copies prototype members and cannot install a constructor, so the port keeps the Rails name as an exported `initialize` function that each including class calls from its own constructor (model.ts). There is no TS `constructor` at the mapped site for the comparison to find — the same shape `ActiveSupport::Messages::Rotator#initialize` above already carries. Scoped to api.rb so a real class's `initialize` is still expected to map to a `constructor`.
  - `initialize` (only in: `api.rb`; ported in TS as `initialize`)
- PERMANENT: it calls `ruby2_keywords`, which marks a Ruby method's last Hash argument as keywords. JS has one kind of argument.
  - `apply_ruby2_keyword` (only in: `base.rb`)
- `Thor::Base.subclass_files` (base.rb:138-140) groups subclasses by the `caller` file that defined them (`register_klass_file`, base.rb:145-151), and its only reader is `Thor::Runner`, which is not ported. Scoped to thor's base.rb.
  - `subclass_files` (only in: `base.rb`)
- `OutputBuffer` delegates `encoding`, `encode!` and `force_encoding` to its raw String (buffers.rb:27). Each reads or rewrites a String's encoding tag, which a JS string does not have (docs/porting/strings.md § "A String has no encoding tag either"). PERMANENT.
  - `encoding`, `encode!`, `force_encoding` (only in: `buffers.rb`)
- FileStore#lock_file (file_store.rb:147-159) takes an advisory `File::LOCK_EX` flock around a read-modify-write so concurrent PROCESSES serialize on the entry file. There is no flock in the async fs surface trails is allowed to use (no node:* imports), and no portable equivalent, so the increment/decrement path runs unguarded. Scoped to cache/file_store.rb.
  - `lock_file` (only in: `cache/file_store.rb`)
- MemoryStore#synchronize (memory_store.rb:191-193) is `@monitor.synchronize(&block)` — the Monitor that makes MemoryStore thread-safe across Ruby threads. JavaScript has no threads and no preemption inside a synchronous body, so every read_entry/write_entry the Ruby method wraps is already atomic and a ported wrapper could only be an inert `block()` call. Scoped to memory_store.rb so it cannot silence a genuine `synchronize` elsewhere.
  - `synchronize` (only in: `cache/memory_store.rb`)
- PERMANENT: docs/porting/out-of-scope.md § "dalli's wire layer is memjs".
  - `pipelined_getter`, `pipelined_setter`, `pipelined_deleter` (only in: `client.rb`)
- not called by activerecord
  - `query_info`, `info` (only in: `client.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `==`, `marshal_dump`, `marshal_load`, `inspect_short`, `null_string`, `null_string=`, `type_map`, `type_map=` (only in: `coder.rb`)
- ember-cli-rails calls CommandLine#command alone, with no options; these run a command, or read an option or a search path that it never sets.
  - `logger`, `logger=`, `runner`, `runner=`, `path`, `path=`, `environment`, `runner_options`, `fake!`, `unfake!`, `best_runner`, `exit_status`, `run`, `command_output`, `command_error_output`, `output`, `colored`, `log`, `path_prefix`, `os_path_prefix`, `unix_path_prefix`, `windows_path_prefix`, `execute`, `bit_bucket`, `stringify_keys` (only in: `command_line.rb`)
- `ViteRuby::Commands#legacy_yarn_version?` (vite_ruby/lib/vite_ruby/commands.rb:44-46) and its `YARN_PRODUCTION` arm (lib/tasks/vite.rake:92-94) are not ported: trails apps use pnpm, never yarn (docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope"). PERMANENT.
  - `legacy_yarn_version?` (only in: `commands.rb`)
- ActiveSupport::Concurrency::ShareLock (concurrency/share_lock.rb) is a reader-writer lock built on `Monitor` + `ConditionVariable`: it tracks per-Thread share counts, blocks a thread until the waiters it conflicts with drain, and exists because MRI preempts threads between any two bytecodes. JS has no preemption — a turn of the event loop runs to completion — so there is no window for the sharing/exclusive counts to be observed torn, and nothing for a thread to block on: trails' Interlock/Executor callers take the null lock (concurrency/null-lock.ts), which is what Rails itself substitutes when it does not need the real one. Scoped to share_lock.rb so `exclusive`, `sharing`, `initialize` and `raw_state` stay expected everywhere else.
  - `initialize`, `raw_state`, `start_exclusive`, `stop_exclusive`, `start_sharing`, `stop_sharing`, `exclusive`, `sharing`, `yield_shares`, `busy_for_exclusive?`, `busy_for_sharing?`, `eligible_waiters?`, `wait_for` (only in: `concurrency/share_lock.rb`)
- `config` / `config_file` / `read_config` are the memoized read of test/config.yml; trails ships no config.yml — the `connections:` hash is expressed directly as the CONNECTIONS table in packages/activerecord/test/support/connection.ts and the sub-setting readers in config.ts — so there is no file to locate, copy from config.example.yml, or parse. Scoped to config.rb, the only Ruby file in the tree that defines these names. `expand_config` is NOT skipped: it is ported at connection.ts and pairs there now that the reopened-module bucketing is fixed.
  - `config`, `config_file`, `read_config` (only in: `config.rb`)
- PERMANENT: `ensure_fiber_workers_have_required_dependency` (configuration.rb:136-143) only `require`s the `async` gem, which trails inlines into FiberPool (packages/solid-queue/CLAUDE.md, "`FiberPool` inlines the `async` gem").
  - `ensure_fiber_workers_have_required_dependency` (only in: `configuration.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `quote_connstr`, `connect_hash_to_string`, `parse_connect_args`, `copy_data`, `transaction`, `conndefaults`, `conninfo_hash`, `ssl_attributes`, `check_socket`, `get_result`, `get_copy_data`, `setnonblocking`, `isnonblocking`, `put_copy_data`, `put_copy_end`, `encrypt_password`, `new`, `ping`, `async_send_api=`, `async_api=`, `async_get_result`, `async_get_copy_data`, `async_setnonblocking`, `async_isnonblocking`, `nonblocking?`, `async_put_copy_data`, `async_put_copy_end`, `async_encrypt_password`, `async_reset`, `async_cancel`, `isthreadsafe`, `async_connect`, `connect`, `open`, `setdb`, `setdblogin`, `async_ping`, `async_describe_portal`, `async_describe_prepared`, `async_exec_params`, `async_exec_prepared`, `async_flush`, `async_get_last_result`, `async_prepare`, `async_query`, `async_set_client_encoding`, `backend_key`, `backend_pid`, `connect_poll`, `connect_start`, `connection_needs_password`, `connection_used_password`, `conninfo`, `conninfo_parse`, `consume_input`, `db`, `decoder_for_get_copy_data`, `decoder_for_get_copy_data=`, `describe_portal`, `describe_prepared`, `discard_results`, `encoder_for_put_copy_data`, `encoder_for_put_copy_data=`, `enter_pipeline_mode`, `error_message`, `escape_literal`, `exit_pipeline_mode`, `external_encoding`, `field_name_type`, `field_name_type=`, `flush`, `flush_data=`, `get_client_encoding`, `getssl`, `host`, `hostaddr`, `internal_encoding`, `internal_encoding=`, `is_busy`, `lo_close`, `lo_creat`, `lo_create`, `lo_export`, `lo_import`, `lo_lseek`, `lo_open`, `lo_read`, `lo_seek`, `lo_tell`, `lo_truncate`, `lo_unlink`, `lo_write`, `loclose`, `locreat`, `locreate`, `loexport`, `loimport`, `lolseek`, `loopen`, `loread`, `loseek`, `lotell`, `lotruncate`, `lounlink`, `lowrite`, `make_empty_pgresult`, `notifies_wait`, `options`, `parameter_status`, `pass`, `pipeline_status`, `pipeline_sync`, `port`, `protocol_version`, `reset_poll`, `reset_start`, `reset_start2`, `send_describe_portal`, `send_describe_prepared`, `send_flush_request`, `send_prepare`, `send_query_params`, `send_query_prepared`, `set_default_encoding`, `set_error_context_visibility`, `set_error_verbosity`, `set_notice_processor`, `set_single_row_mode`, `socket`, `ssl_attribute`, `ssl_attribute_names`, `ssl_in_use?`, `sync_cancel`, `sync_connect`, `sync_describe_portal`, `sync_describe_prepared`, `sync_encrypt_password`, `sync_exec`, `sync_exec_params`, `sync_exec_prepared`, `sync_flush`, `sync_get_copy_data`, `sync_get_last_result`, `sync_get_result`, `sync_isnonblocking`, `sync_ping`, `sync_prepare`, `sync_put_copy_data`, `sync_put_copy_end`, `sync_reset`, `sync_set_client_encoding`, `sync_setnonblocking`, `trace`, `tty`, `untrace`, `user` (only in: `connection.rb`)
- Node's event loop stands in for Action Cable's `NIO::Selector` and its thread (packages/actioncable/CLAUDE.md, "Node's event loop stands in for Action Cable's nio4r selector"). `spawn`, `run` and `wakeup` own and interrupt the selector thread (stream_event_loop.rb:62-133).
  - `spawn`, `run`, `wakeup` (only in: `connection/stream_event_loop.rb`)
- `Date#acts_like_date?` (core_ext/date/acts_like.rb:7), DateTime's `acts_like_date?` / `acts_like_time?` (core_ext/date_time/acts_like.rb:8-14) and `Time#acts_like_time?` (core_ext/time/acts_like.rb:6-8) are marker methods: Ruby reopens the class to hang an empty predicate on it so `Object#acts_like?` can find it with `respond_to?`. Two things follow, and they differ by receiver. (1) `Time#acts_like_time?` IS ported, as a real marker method: trails' `::Time` is a class the port owns (packages/date/lib/time.ts), so the reopening ports literally and `Object.actsLike` answers its `:time` arm through `respond_to?` exactly as Ruby does. It is skipped HERE only because activesupport cannot reopen another package's class, so the member lands at that class rather than at this Rails path. (2) The remaining receivers — `Temporal.PlainDate` / `PlainDateTime` / `ZonedDateTime` / `Instant` and a JS `Date` — are built-ins the port does not monkey-patch, so their markers are `TEMPORAL_METHOD_TABLE` seats (packages/date/lib/acts-like.ts) that `Object.actsLike`'s `respond_to?` finds, seated by the package that owns the Temporal receivers rather than at this Rails path. Scoped to the three acts_like.rb files: `TimeWithZone#acts_like_time?` is a real method on a trails-owned class and IS ported (time-with-zone.ts:858).
  - `acts_like_date?`, `acts_like_time?` (only in: `core_ext/date/acts_like.rb`, `core_ext/date_time/acts_like.rb`, `core_ext/time/acts_like.rb`)
- Zeitwerk's `Module#autoload` and `Kernel#require` decorations are not ported: JS has no hook on an unresolved identifier and no synchronous `import()` (packages/zeitwerk/CLAUDE.md, "`Module#autoload` is a build step"). PERMANENT.
  - `require`, `const_added` (only in: `core_ext/kernel.rb`, `core_ext/module.rb`)
- Ruby module-body metaprogramming DSL. `alias_attribute` (core_ext/module/aliasing.rb) defines reader/writer/predicate methods by `module_eval`ing generated source, which needs runtime source evaluation that does not exist in TypeScript. (ActiveRecord's own `alias_attribute` is a separate method on ActiveRecord::Base and is ported there.)
  - `alias_attribute` (only in: `core_ext/module/aliasing.rb`)
- `attr_internal_define` (core_ext/module/attr_internal.rb:26-31) is the shared `define_method` back end for `attr_internal_reader`/`_writer`, and `attr_internal_naming_format` is the `attr_accessor`-generated pair for the `@_%s` template it interpolates. trails' `attrInternal*` helpers assign the underlying property directly rather than generating methods from a name template, so there is no format string to expose and no define_method back end to name.
  - `attr_internal_define` (only in: `core_ext/module/attr_internal.rb`)
- `attr_internal_naming_format` is a `class << self` `attr_reader` beside a hand-written `attr_internal_naming_format=` (core_ext/module/attr_internal.rb:22-35). A module-level binding has no accessor syntax in TS, so the pair is ported as `getAttrInternalNamingFormat`/`setAttrInternalNamingFormat` (module-ext.ts).
  - `attr_internal_naming_format` (only in: `core_ext/module/attr_internal.rb`; ported in TS as `getAttrInternalNamingFormat` / `setAttrInternalNamingFormat`)
- Ruby method-(re)definition machinery: `silence_redefinition_of_method` exists to suppress MRI's method-redefined warning, `redefine_singleton_method` wraps `define_singleton_method` in that suppression, and `method_visibility` reports the public/protected/private state MRI stores per method (core_ext/module/redefine_method.rb:5-22). JS has no redefinition warning to silence — reassigning a prototype property is silent — and no runtime visibility state to query, so all three collapse to a plain assignment the port already does inline at every call site.
  - `silence_redefinition_of_method`, `redefine_singleton_method`, `method_visibility` (only in: `core_ext/module/redefine_method.rb`)
- `Correctable#to_s` and `original_message`'s `SKIP_TO_S_FOR_SUPER_LOOKUP` walk (did_you_mean core_ext/name_error.rb:26-46) are the `else` arm of `if Exception.method_defined?(:detailed_message)` (:3), a pre-3.2 Ruby fallback; ruby-compat's `Exception` defines `detailedMessage`. Scoped to name_error.rb.
  - `to_s` (only in: `core_ext/name_error.rb`)
- `String#squish!` and `String#remove!` (core_ext/string/filters.rb:21-25,40-46) mutate the receiver via `gsub!`/`strip!`. A JS string is an immutable primitive — there is no receiver to mutate and no way to hand the caller back a changed one — so the bang forms cannot exist; `squish` and `remove` are the whole surface.
  - `squish!`, `remove!` (only in: `core_ext/string/filters.rb`)
- The `*_without_*` halves of Rails' alias_method chains around Ruby's Time operators `+`/`-`/`<=>`/`eql?` (time/calculations.rb:304-355). Each aliases the core-Ruby operator, which in trails IS `@blazetrails/date`'s own `Time#plus`/`#minus`/`#compare`/`#eql`, so it has nothing of its own to name. `at_without_coercion` (:59) is the same case for core `Time.at`. The `*_with_*` halves are NOT skipped — they are ported onto `Time` in core-ext/time/calculations.ts. Scoped to time/calculations.rb.
  - `plus_without_duration`, `minus_without_duration`, `minus_without_coercion`, `compare_without_coercion`, `eql_without_coercion`, `at_without_coercion` (only in: `core_ext/time/calculations.rb`)
- PERMANENT — `ActiveRecord::Core#to_ary` (core.rb:822-832) is private and answers `nil`, defined only so `Array#flatten` does not reach a record's `method_missing`. A trails record has no `method_missing` to reach (packages/activerecord/CLAUDE.md § "Records are not Proxies"), and a private method is visible to `rbObjRespondTo` (docs/porting/visibility.md § "Method visibility is compile-time only"), so a `toAry` member would make every record answer `respond_to?(:to_ary)`, which Rails' record does not: `serializable_hash` (active_model/serialization.rb:141) and `fields_for_with_nested_attributes` (form_helper.rb:2713-2718) branch on it. Scoped to core.rb, and to base.rb, which includes `Core`, so every other `to_ary` stays scored.
  - `to_ary` (only in: `core.rb`, `base.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `scan_str`, `load_file`, `scan_file` (only in: `css/tokenizer.rb`)
- `Dependencies.search_for_file` (dependencies.rb:83-90) has one caller, `require_dependency` (dependencies/require_dependency.rb:18), which appends `.rb` and searches `autoload_paths` to hand `Kernel#require` an absolute path. `require_dependency` is obsolete in Rails and is not ported: ESM has no synchronous `require`, and a constant is reached by a plain ES import (docs/porting/constant-resolution.md, "Call-time constant resolution"). Scoped to dependencies.rb.
  - `search_for_file` (only in: `dependencies.rb`)
- PERMANENT: the non-MRI `WeakSet` arm (`RUBY_ENGINE != "ruby"`, descendants_tracker.rb:27-53); trails ports the MRI arm, a `WeakSet < ObjectSpace::WeakMap`.
  - `initialize`, `include?` (only in: `descendants_tracker.rb`)
- PERMANENT: it reads a condition that is a string of Ruby source — packages/state-machines/CLAUDE.md § "Ruby-source strings are not evaluated".
  - `constant`, `evaluated` (only in: `diagram/conditions.rb`)
- PERMANENT: it reads a condition that is a string of Ruby source — packages/state-machines/CLAUDE.md § "Ruby-source strings are not evaluated".
  - `never?` (only in: `diagram/introspection.rb`)
- ActiveSupport::Duration#+@ (`def +@; self; end`, duration.rb:326) is Ruby's unary-plus operator returning self. TS has no syntax that dispatches to a named method for `+duration` — the unary `+` coerces through `valueOf()` to a number — so a ported `identity()` method would be inert dead code no caller can reach (unlike `-@` → `negate`, which is called from `minus()` via `other.negate()`). Date::Infinity#+@ (`def +@() self.class.new(+d) end`, date's lib/date.rb:33) is the same operator in the same situation, and nothing in date.rb calls it by name. Scoped to duration.rb and date.rb so it can't silence a genuine `+@` gap elsewhere.
  - `+@` (only in: `duration.rb`, `date.rb`)
- PERMANENT: it checks a string of Ruby source before `eval` — packages/state-machines/CLAUDE.md § "Ruby-source strings are not evaluated".
  - `validate_eval_string` (only in: `eval_helpers.rb`)
- PERMANENT: trailties CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)": `github` writes a Gemfile `github` source block, and `append_file_with_newline` appends a Gemfile line for `gem` / `gem_group` / `github` (generators/actions.rb:125-140, :511-515); `gem` writes the `package.json` entry instead, so neither has a mapped artifact.
  - `github`, `append_file_with_newline` (only in: `generators/actions.rb`, `generators/base.rb`)
- PERMANENT: docs/porting/out-of-scope.md, "Trails installs published versions only (`--edge`, `--main`, `--master`)": no generated app points at a branch of the repository.
  - `edge_branch`, `github` (only in: `generators/app_base.rb`)
- PERMANENT: Ruby-engine facts with no Node analogue. `jruby?` (generators/app_base.rb:747-749) is `defined?(JRUBY_VERSION)`, and `version_manager_ruby_version` (:751-761) fills only `ruby-version.tt` from rbenv, rvm and `RUBY_ENGINE`; a trails app runs on Node and writes no `.ruby-version`.
  - `jruby?`, `version_manager_ruby_version` (only in: `generators/app_base.rb`)
- PERMANENT: trailties CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)": Puma (`web_server_gemfile_entry`), propshaft (`asset_pipeline_gemfile_entry`), jbuilder (`jbuilder_gemfile_entry`) and `bundle lock --add-platform` (`add_bundler_platforms`) are rows that section marks not ported.
  - `web_server_gemfile_entry`, `asset_pipeline_gemfile_entry`, `jbuilder_gemfile_entry`, `add_bundler_platforms` (only in: `generators/app_base.rb`)
- The importmap-rails branch (`javascript_configuration_generator.rb:15-17,27-29,35-48`) is not ported: trails serves JavaScript through Vite (docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope"). PERMANENT.
  - `importmap?`, `setup_importmap` (only in: `generators/devise/webauthn/javascript_configuration/javascript_configuration_generator.rb`)
- The repo-wide `yarn` to `pnpm` token rename would give the yarn and pnpm steps one TS name; the gem supports both package managers.
  - `identify_as_yarn_project` (only in: `generators/ember/heroku/heroku_generator.rb`; ported in TS as `identifyAsYarnProject`)
- PERMANENT: trailties CLAUDE.md, "A Gemfile is a package.json (`GemfileEntry`, `bundle install`, gemspec)": benchmark-ips (`add_ips_to_gemfile`, and the `ips_installed?` guard it sits behind, rails/benchmark/benchmark_generator.rb:18-27) is a row that section marks not ported, and `.ruby-version` (`ruby_version`, rails/app/app_generator.rb:54-56) maps onto `.node-version`, which `node_version` already writes.
  - `add_ips_to_gemfile`, `ips_installed?`, `ruby_version` (only in: `generators/rails/benchmark/benchmark_generator.rb`, `generators/rails/app/app_generator.rb`)
- `Rack::Headers` aliases `key?` to `has_key?` (headers.rb:144-147). Dropping a predicate's `?` maps `key?` onto the TS spelling `key`, but `headers.ts` already spells `Hash#key(value)` — the value-to-key lookup Headers inherits rather than redefines, and which rack's own suite exercises — at that name, so the mapped site is occupied by a DIFFERENT Ruby method. The faithful port of the alias is `hasKey` (headers.ts:52), the port of the `has_key?` it aliases; a second declaration could only be a synonym under a name Rails does not have. Scoped to headers.rb so `key?` stays expected wherever the spelling is free. `include?` and `member?`, the other two aliases, map to free spellings and stay reported.
  - `key?` (only in: `headers.rb`; ported in TS as `hasKey`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `meta_encoding`, `meta_encoding=` (only in: `html4/document.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `implied_start_tag?`, `implied_end_tag?`, `save_end_tag?`, `deprecated?`, `default_sub_element`, `optional_attributes`, `deprecated_attributes`, `required_attributes`, `name`, `name=`, `startTag`, `startTag=`, `endTag`, `endTag=`, `saveEndTag`, `saveEndTag=`, `empty`, `empty=`, `depr`, `depr=`, `dtd`, `dtd=`, `isinline`, `isinline=`, `desc`, `desc=`, `subelts`, `subelts=`, `defaultsubelt`, `defaultsubelt=`, `attrs_opt`, `attrs_opt=`, `attrs_depr`, `attrs_depr=`, `attrs_req`, `attrs_req=`, `initialize` (only in: `html4/element_description_defaults.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `encoding_found` (only in: `html4/encoding_reader.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `finish` (only in: `html4/sax/push_parser.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `HTML5` (only in: `html5.rb`)
- `Testing::Isolation::Forking#run_in_isolation` is not ported: Ruby's `fork` has no Node counterpart (docs/porting/runtime-facts.md, "Runtime facts Node does not expose"), so only the Subprocess arm's `runInIsolation` exists. PERMANENT.
  - `run_in_isolation` (only in: `isolation.rb`; ported in TS as `runInIsolation`)
- `Loader.for_gem`, `for_gem_extension` and `Registry.loader_for_gem` are not ported: trails has no Ruby packaging concept, and `Registry.loaderForPackage` reads a `package.json` (RFC 0213 § "Non-goals", owner decision on trails#9619). PERMANENT.
  - `for_gem`, `for_gem_extension`, `loader_for_gem`, `gem_loaders_by_root_file` (only in: `loader.rb`, `registry.rb`)
- PERMANENT: needs an extension outside the `Mash` closure (packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported").
  - `load`, `with_accessors!` (only in: `mash.rb`)
- PERMANENT: defined only below Active Record 5.1 (`unless` gem_version guard); trails ports Rails 8, and the port defines them behind the same guard, under the attribute-method spelling the callers dispatch.
  - `saved_change_to_encrypted_password?`, `encrypted_password_before_last_save`, `will_save_change_to_encrypted_password?` (only in: `models/compatibility/active_record_patch.rb`)
- The GC and allocation counters on Notifications::Event (notifications/instrumenter.rb:174-186, :213-227): `gc_time` and `allocations` are differences of `now_gc` / `now_allocations`, which read `GC.total_time` and `GC.stat(:total_allocated_objects)`. A JS engine exposes neither — there is no counter to read without a `node:*` import the trails packages are forbidden — and a port returning a constant would report `0` allocations and `0` GC time for every event, i.e. read as measured when nothing was measured. Scoped to notifications/instrumenter.rb so the names stay expected anywhere a real counter is ported.
  - `gc_time`, `allocations`, `now_gc`, `now_allocations` (only in: `notifications/instrumenter.rb`)
- ActiveSupport::Autoload plumbing that `NumberHelper` gets from `extend ActiveSupport::Autoload` (number_helper.rb:8-19): `autoload`, `autoload_under`, `autoload_at`, `eager_autoload` and `eager_load!` register a constant name against a file for Zeitwerk to resolve on first reference, and `eager_load!` forces the whole set in production. ESM has no autoload — every converter module is a static `import` at the top of number-helper.ts, resolved before the module body runs — so there is nothing to register and nothing to force. Scoped to number_helper.rb so the names stay expected on the ported surface, dependencies/autoload.rb.
  - `autoload`, `autoload_under`, `autoload_at`, `eager_autoload`, `eager_load!` (only in: `number_helper.rb`)
- PERMANENT: defined only `if defined?(Devise::BaseSanitizer)`, the Devise 3 sanitizer; the vendored devise does not define it, so Ruby never defines these methods and `ParameterSanitizer#initialize` is the live arm.
  - `invite`, `accept_invitation`, `permit`, `attributes_for` (only in: `parameter_sanitizer.rb`)
- `Thor::Option#initialize` (parser/option.rb:7-16) assigns `@check_default_type` and `@repeatable` and only then calls `super`, and `Thor::Argument#initialize` (parser/argument.rb:8-26) ends in `validate!`, whose `Option` override reads both ivars (option.rb:126-158). A JS constructor cannot touch `this` before `super()` returns, so the port keeps the Ruby name as an `initialize` method `Argument`'s constructor delegates to and `Option` overrides, calling `super.initialize` where Ruby calls `super` — the same shape `ActiveRecord::Fixture#initialize` above already carries. Scoped to thor's parser/argument.rb and parser/option.rb so a real class's `initialize` is still expected to map to a `constructor`.
  - `initialize` (only in: `parser/argument.rb`, `parser/option.rb`; ported in TS as `initialize`)
- The repo-wide `yarn` to `pnpm` token rename would give `yarn` and `pnpm` one TS name; the gem supports both package managers.
  - `yarn` (only in: `path_set.rb`; ported in TS as `yarn`)
- The repo-wide `yarn` to `pnpm` token rename would give `yarn?` and `pnpm?` one TS name; the gem supports both package managers.
  - `yarn?` (only in: `path_set.rb`, `app.rb`; ported in TS as `isYarn`)
- PERMANENT: it requires a persistence file by name. An ES import loads it (docs/porting/constant-resolution.md).
  - `require_persistence` (only in: `persistence.rb`)
- PERMANENT: it requires the after_commit_everywhere gem, raises LoadError for an old version, and warns that the callback is unsafe without it. Active Record's transaction has `afterCommit` here, so there is no gem to look for.
  - `aasm_execute_after_commit` (only in: `persistence/active_record_persistence.rb`)
- `PG.library_version` is `PQlibVersion()` and node-pg links no libpq (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `library_version` (only in: `pg.rb`, `../pg.rb`)
- PERMANENT: `Process.respond_to?(:fork)` is false in Node (docs/porting/runtime-facts.md), so `PIDCache` ports the arm for a Ruby without fork (pid_cache.rb:5-7), and these belong to the arm that watches `Process._fork` (pid_cache.rb:8-26).
  - `update!`, `_fork` (only in: `pid_cache.rb`)
- PERMANENT: Interruptible's self-pipe (processes/interruptible.rb:5-8,17,34-38) wakes a sleeping process through `IO.pipe`; a Node process has one thread, so `interrupt` / `interruptible_sleep` wake through a ruby-compat `Queue`.
  - `self_pipe`, `create_self_pipe` (only in: `processes/interruptible.rb`)
- PERMANENT: docs/porting/out-of-scope.md § "dalli's wire layer is memjs".
  - `flushed_write`, `sock`, `pipeline_response_setup`, `pipeline_next_responses`, `pipeline_abort`, `pipeline_timed_out!`, `pipeline_complete?`, `held_replies?`, `verify_pipelined_state`, `pipelined_get`, `pipelined_get_interleaved`, `drain_pipeline_responses`, `response_buffer`, `expect_reply_keys`, `unexpected_reply_key?`, `reply_key_form`, `abandon_pipeline`, `finish_pipeline`, `reconnect_on_pipeline_complete!`, `raise_pipeline_closed`, `clear_pipeline` (only in: `protocol/base.rb`)
- `alias_method :then, :with` (redis_client.rb:335, pooled.rb:53) lets a client or a pool stand in for a `ConnectionPool`. JavaScript calls an object's `then` when a promise resolves with it, so `await client` and an async function that returns a client would call `with` and hang. Call `with`. PERMANENT.
  - `then` (only in: `redis_client.rb`, `pooled.rb`)
- `ActiveRecord::Relation#then` (relation.rb:1157-1165) chains a block onto the relation's `@future_result`, else falls to `Kernel#then`. A trails relation is evaluated by an async query, so `Relation.prototype` carries the `then` / `catch` / `finally` that `await rel` calls, installed by `applyThenable` and declared on the class without a body (packages/activerecord/CLAUDE.md § "`Relation` is evaluated by an async query"). Scoped to relation.rb so `FutureResult#then` and any other definition stay scored.
  - `then` (only in: `relation.rb`)
- `GeneratedRelationMethods#generate_method` (relation/delegation.rb:66-85) `module_eval`s a delegator per scope onto a module every Relation subclass includes. trails generates none: a delegated class method answers through the Relation Proxy's miss path (RFC 0266, question 2, option C, docs/porting/modules.md "Many includers: no list"). PERMANENT.
  - `generate_method` (only in: `relation/delegation.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `field_names_as`, `autoclear?`, `binary_tuples`, `check`, `check_result`, `cleared?`, `cmd_status`, `cmdtuples`, `column_values`, `each_row`, `error_message`, `fformat`, `field_name_type`, `field_name_type=`, `field_values`, `fname`, `fnumber`, `freeze`, `fsize`, `getisnull`, `getlength`, `nfields`, `nparams`, `num_fields`, `num_tuples`, `oid_value`, `paramtype`, `res_status`, `result_error_message`, `result_status`, `result_verbose_error_message`, `stream_each`, `stream_each_row`, `stream_each_tuple`, `tuple`, `tuple_values`, `verbose_error_message` (only in: `result.rb`)
- PERMANENT: a Ruby Symbol is a JS string, so `RESP3::DUMP_TYPES` dumps `:GET` with `dumpString`, and `dump_symbol` (resp3.rb:124-132) has no value to answer for.
  - `dump_symbol` (only in: `ruby_connection/resp3.rb`)
- tasks RFC 0204-actionmailer-and-mail-port, Transport edges: the socket is nodemailer's `SMTPConnection`, so Net::SMTP's socket setup members are not ported. PERMANENT.
  - `tcp_socket`, `ssl_socket`, `new_internet_message_io` (only in: `smtp.rb`, `authenticator.rb`, `auth_plain.rb`, `auth_login.rb`, `auth_cram_md5.rb`, `auth_xoauth2.rb`)
- PERMANENT: `ParserExtractor` ports its `if defined?(Prism)` arm (source_annotation_extractor.rb:25-33) over the TypeScript scanner; `Parser < Ripper` with `comments` / `on_comment` (:35-47) is the fallback for a Ruby without Prism and has no JS counterpart.
  - `comments`, `on_comment` (only in: `source_annotation_extractor.rb`)
- redis.rb:212-252 switches on the redis-rb version. trails ports the redis-rb 5 arm (`extract_subscribed_client(conn)` answers `conn`), as `packages/redis` ports redis-rb 6: it subscribes on the connection itself and has no inner raw client to write to. The redis-rb 4 arm's `SubscribedClient#send_command` writes to `conn._client`, so it has no counterpart.
  - `send_command` (only in: `subscription_adapter/redis.rb`)
- `Template#offset` and `#locals_code` (template.rb:541-576) build the `module_eval` line offset and the Ruby locals binding of `compiled_source`, which `virtualizeTse` writes as TypeScript at build time; `#find_node_by_id` (template.rb:405-415) walks the Prism tree `spot` parses, and `spot` is line-based (packages/actionview/CLAUDE.md § "Templates are precompiled"). PERMANENT.
  - `offset`, `locals_code`, `find_node_by_id` (only in: `template.rb`)
- The minitest runner plumbing on ActiveSupport::TestCase (test_case.rb). `parallelize` is ported as a function, not a TestCase class method: vitest starts its workers from the main process, so an app calls `parallelize` of packages/trailties/lib/test-unit/parallelize.ts from its test/global-setup.ts. `parallelize_before_fork`, `parallelize_setup` and `parallelize_teardown` are ported on TestCase and are NOT skipped. `method_name` is the `alias_method :method_name, :name` onto Minitest::Test#name. `test_order` / `test_order=` are NOT skipped: they read and write the `ActiveSupport.test_order` global (test_case.rb:34-46, active_support.rb:100), a value seat that is portable whoever runs the tests. (The `test "..." do` macro test_case.rb:153 extends in is skipped against its own file, testing/declarative.rb.) Scoped to test_case.rb — the assertion helpers this file picks up by `include` (assert_not*, assert_raises, assert_difference, assert_changes, assert_deprecated, stub_const, the TimeHelpers travel/freeze family) are NOT skipped: they are portable and still counted against testing/assertions.rb and its siblings.
  - `method_name`, `parallelize` (only in: `test_case.rb`)
- PERMANENT: `LineFiltering.extended` picks `MT5#run` or `MT6#run_suite` by `Minitest::VERSION` (test_unit/line_filtering.rb:7-15). trails has one runner, so the port carries the single `run` arm, and Minitest is not ported (operator ruling, 2026-11-24).
  - `run_suite` (only in: `test_unit/line_filtering.rb`)
- PERMANENT: trailties CLAUDE.md, "`TestParser` reads TypeScript, so its Ripper fallback is not ported". `class TestParser < Ripper` (test_unit/test_parser.rb:52-133) is the fallback for a Ruby without Prism, parsing Ruby through Ripper's event callbacks. The port reads TypeScript through the compiler API in the Prism arm's `ranges`, so no Ripper event exists to handle.
  - `initialize`, `parse`, `on_def`, `on_method_add_block`, `on_command_call`, `first_arg`, `just_lineno`, `on_method_add_arg`, `on_command`, `on_stmts_add`, `on_arg_paren`, `on_bodystmt`, `on_ident`, `on_do_block`, `on_stmts_new`, `on_brace_block`, `on_args_new`, `on_args_add`, `on_args_add_block` (only in: `test_unit/test_parser.rb`)
- ActiveSupport::Testing::Declarative#test (testing/declarative.rb:13) is the `test "..." do` declaration macro: it defines a `test_<name>` method on the class for minitest to discover by reflection. vitest discovers nothing by reflection — a test is the `it("...")` call itself, which is also the spelling parity:test matches Rails test names through — so the macro has no port to point at. Scoped to declarative.rb, its only definition site (test_case.rb:153 merely `extend`s the module), so `test` stays expected anywhere it is a real method.
  - `test` (only in: `testing/declarative.rb`)
- ActiveSupport::Testing::Parallelization (testing/parallelization.rb) forks OS processes, hands each one a DRb queue and re-runs the setup hooks in the child. vitest owns process/worker parallelism in trails — the pool and the work distribution are its config, not something the port reimplements — so there is no worker pool for `start` to fork. The hook lists, `before_fork` and the cleanup hooks of `shutdown` are ported, are called by packages/trailties/lib/test-unit/parallelize.ts, and are NOT skipped. Scoped to parallelization.rb so `start` stays expected everywhere else.
  - `start` (only in: `testing/parallelization.rb`)
- ActiveSupport::Testing::Parallelization::Server (testing/parallelization/server.rb) is a DRb-published queue of test jobs. vitest owns work distribution in trails, so it has no object to hang off. Scoped to server.rb.
  - `initialize`, `record`, `pop`, `start_worker`, `stop_worker`, `active_workers?`, `interrupt`, `shutdown` (only in: `testing/parallelization/server.rb`)
- ActiveSupport::Testing::Parallelization::Worker (testing/parallelization/worker.rb) forks a child that pops jobs off the DRb queue and reports back over it. vitest starts the workers and distributes the tests in trails, so the fork, the job loop and the process title have no port, and `initialize` takes no DRb `url`. `after_fork` and `run_cleanup` are ported on Worker, are called by packages/trailties/lib/test-help.ts, and are NOT skipped. Scoped to worker.rb.
  - `initialize`, `start`, `work_from_queue`, `perform_job`, `safe_record`, `add_setup_exception`, `set_process_title` (only in: `testing/parallelization/worker.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `decode` (only in: `text_decoder/copy_row.rb`, `text_decoder/from_base64.rb`, `text_decoder/identifier.rb`, `text_decoder/record.rb`, `text_decoder/string.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `encode` (only in: `text_encoder/bytea.rb`, `text_encoder/copy_row.rb`, `text_encoder/float.rb`, `text_encoder/identifier.rb`, `text_encoder/quoted_literal.rb`, `text_encoder/record.rb`, `text_encoder/string.rb`, `text_encoder/to_base64.rb`)
- Rake's `ThreadPool#__queue__` is a test-only reader, and cpu_counter.rb's `unless method_defined?(:count)` fallback is kept from loading by `Etc.nprocessors`. PERMANENT.
  - `initialize`, `__queue__`, `count_via_java_runtime`, `count_via_win32`, `count_via_cpuinfo`, `count_via_sysctl`, `run`, `resolve_command`, `look_for_command`, `in_path_command` (only in: `thread_pool.rb`, `promise.rb`, `cpu_counter.rb`)
- Ruby's Marshal hooks on TimeWithZone (time_with_zone.rb:529-535): `marshal_dump` answers the `[utc, time_zone.name, time]` triple `Marshal.dump` writes and `marshal_load` rebuilds the receiver from it. JS has no Marshal — no core serializer that consults a per-class hook — so neither has a caller to answer, and a hand-rolled pair would be a trails invention rather than a port. Scoped to time_with_zone.rb.
  - `marshal_dump`, `marshal_load` (only in: `time_with_zone.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `coders` (only in: `type_map_by_class.rb`, `type_map_by_mri_type.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `build_column_map`, `coders`, `max_rows_for_online_lookup`, `max_rows_for_online_lookup=`, `rm_coder` (only in: `type_map_by_oid.rb`)
- not called by activerecord or actioncable (packages/pg/CLAUDE.md, "The pg port carries only what trails calls"). PERMANENT.
  - `fit_to_copy_get`, `fit_to_query`, `fit_to_result`, `typecast_copy_get`, `typecast_query_param`, `typecast_result_value` (only in: `type_map_in_ruby.rb`)
- not called by trails (RFC 0262: addressable is ported to what geared_pagination calls).
  - `freeze`, `hostname`, `hostname=`, `tld`, `tld=`, `domain`, `origin`, `origin=`, `inferred_port`, `default_port`, `basename`, `extname`, `request_uri`, `request_uri=`, `relative?`, `absolute?`, `join`, `join!`, `merge`, `merge!`, `route_from`, `route_to`, `normalize`, `normalize!`, `display_uri`, `eql?`, `omit`, `omit!`, `empty?`, `replace_self`, `relative_path_from`, `force_utf8_encoding_if_needed`, `initialize_clone`, `prepare_to_freeze`, `heuristic_parse`, `convert_path`, `encode`, `escape`, `normalized_encode`, `form_encode`, `form_unencode`, `normalize_path`, `query_pair`, `encode_relative_colons` (only in: `uri.rb`)
- `Thor::Util.escape_html` (util.rb:280-282) is `CGI.escapeHTML`, called only by `Thor::Shell::HTML`, which is not ported: there is no terminal rendering HTML. Scoped to thor's util.rb.
  - `escape_html` (only in: `util.rb`)
- `Thor::Runner` (`runner.rb`, the `thor` executable that installs and runs Thorfiles) is not ported, and these `Thor::Util` members exist only for it: `namespaces_in_content` and `load_thorfile` evaluate a Thorfile inside `Thor::Sandbox` (util.rb:58-70, :153-166), and `user_home`, `thor_root`, `thor_root_glob` and `globs_for` (util.rb:168-216) locate the Thorfiles installed under `~/.thor`. railties never reaches them. Scoped to thor's util.rb.
  - `namespaces_in_content`, `load_thorfile`, `user_home`, `thor_root`, `thor_root_glob`, `globs_for` (only in: `util.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `libxml2_using_system?` (only in: `version/info.rb`)
- `Integer#xchr` and `String#to_xs` (builder xchar.rb:161-198) are the `else` arm of `if String.method_defined?(:encode)` (:97), a Ruby 1.8 fallback that no Ruby since 1.9 loads. Scoped to builder's xchar.rb.
  - `xchr`, `to_xs` (only in: `xchar.rb`)
- PERMANENT: `require_rexml` (xml_mini/rexml.rb:41-46) loads the rexml gem on first parse; trails' REXML port is a static ES import, so `defined?(REXML::Document)` always holds and there is nothing to load.
  - `require_rexml` (only in: `xml_mini/rexml.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `Reader` (only in: `xml.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `deconstruct_keys` (only in: `xml/attr.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `namespace_inheritance`, `namespace_inheritance=`, `create_comment`, `collect_namespaces`, `validate`, `slop!`, `deconstruct_keys` (only in: `xml/document.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `html5_dtd?` (only in: `xml/dtd.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `add_class`, `append_class`, `remove_class`, `remove_attr` (only in: `xml/node_set.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `decorate!`, `swap`, `default_namespace=`, `previous`, `previous=`, `add_namespace`, `classes`, `add_class`, `append_class`, `remove_class`, `kwattr_values`, `kwattr_add`, `kwattr_append`, `kwattr_remove`, `read_only?`, `elem?`, `css_path`, `write_html_to`, `write_xhtml_to`, `write_xml_to`, `deconstruct_keys`, `keywordify`, `write_format_to`, `related_class` (only in: `xml/node.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `xmldecl`, `start_element_namespace`, `end_element_namespace`, `comment`, `processing_instruction` (only in: `xml/sax/document.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `parse_file`, `related_class`, `localname`, `localname=`, `prefix`, `prefix=`, `uri`, `uri=`, `value`, `value=` (only in: `xml/sax/parser.rb`)
- not called by trails (RFC 0259 § "Scoping nokogiri and libxml-ruby"). PERMANENT.
  - `str2`, `str3`, `int1` (only in: `xml/syntax_error.rb`)

## Ruby-only classes

parity:api expects no TS counterpart for these Ruby classes at all — neither
their methods nor their place in the inheritance chain. Each one only papers
over a gap in the Ruby standard library that JavaScript does not have:

- `I18n::JSON`
  - `i18n/lib/i18n/backend/key_value.rb:7-22` defines `I18n::JSON` at load time as whichever JSON library is installed — `:11`/`:14` wrap `Oj` in `encode`/`decode` when the gem is present, and `:19`-`:21` falls back to `JSON = ActiveSupport::JSON`. It is a library-selection shim, not behavior: JavaScript has `JSON` in the language, and its `stringify`/`parse` are that `encode`/`decode`, which is what `KeyValue` calls directly (`packages/i18n/lib/backend/key-value.ts`). Mirroring it would mean adding a trails class whose whole body forwards to a global the language already provides.

## Arity overrides

The advisory arity check (arity.ts) suppresses these Ruby methods — their
positional-arg ranges diverge from the TS port for a documented reason (a Ruby
alias/delegate the extractor reads as zero-arg, a porting-pattern artifact),
not a real signature gap:

- `validates_size_of` is `alias_method :validates_size_of, :validates_length_of`, so the Ruby extractor records the alias with zero positional params (the alias definition carries no signature) while the TS port spells the real `(attribute, options)` signature it forwards to.
  - `validates_size_of`
- `match?` is `delegate :match?, to: :@name` (forwards to String#match?), so the Ruby extractor records the delegation with zero positional params while the TS port spells the real `(pattern)` signature.
  - `match?`
- Static-host porting pattern (CLAUDE.md): these Rails instance/class methods are ported as free functions taking the host class explicitly as a leading `cls` param, so the TS arity is one higher than Rails. The receiver is the definitional self, not a real extra argument.
  - `apply_pending_attribute_modifications`, `reset_default_attributes`
- The real `parse_float` port is `parseFloatRails(num, precision, scale?)`, bound to the validator via prototype assignment plus a `declare parseFloat` type member; the by-name candidate pool only sees the zero-arg `declare` form, not the implementation's arity.
  - `parse_float`
- `build_having_clause` is `alias :build_having_clause :build_where_clause` (query_methods.rb:1654), so the Ruby extractor records the alias with zero positional params while the TS port spells the real `(opts, rest)` signature it forwards to build_where_clause.
  - `build_having_clause`
- `prepare_delete_statement` is `alias :prepare_delete_statement :prepare_update_statement` in both to_sql.rb and mysql.rb, so the Ruby extractor records the alias with zero positional params (the alias definition carries no signature) while the TS port spells the real `(o)` signature it forwards to.
  - `prepare_delete_statement`
- Arel::Visitors::ToSql aliases a family of Ruby value classes to a shared visitor body (`alias :visit_X :unsupported`, `:visit_Set :visit_Array`, `:visit_Arel_Nodes_Quoted :visit_Arel_Nodes_Casted`), so the Ruby extractor records each alias with zero positional params (the alias definition carries no signature) while the TS port spells the real `(o)` / `(o, collector)` signature it forwards to. (ToSql-only names; aliases also defined in dot.rb live in the shared group below.)
  - `visit_Arel_Nodes_Quoted`, `visit_ActiveSupport_Multibyte_Chars`, `visit_ActiveSupport_StringInquirer`, `visit_Class`, `visit_Hash`, `visit_String`
- Arel::Visitors::Dot aliases its node visitors to shared bodies (`visit__regexp`, `visit__no_edges`, `visit__children`, `visit_String`, `visit_Array`), so the Ruby extractor records each alias with zero positional params (the alias definition carries no signature) while the TS port spells the real `(o)` signature it forwards to. (Dot-only names; aliases also defined in to_sql.rb live in the shared group below.)
  - `visit_Arel_Nodes_Regexp`, `visit_Arel_Nodes_NotRegexp`, `visit_Arel_Nodes_CurrentRow`, `visit_Arel_Nodes_Distinct`, `visit_Arel_Nodes_And`, `visit_Arel_Nodes_Or`, `visit_Arel_Nodes_With`, `visit_Integer`, `visit_Arel_Nodes_SqlLiteral`
- Ruby value-class visit aliases defined in BOTH to_sql.rb (alias to `unsupported`) and dot.rb (alias to `visit_String`/`visit_Array`); the extractor reads each alias as zero-arg in either file while the TS ports spell the real `(o)` signature. Scoped to both files (one entry per name keeps the override-name set globally unique).
  - `visit_BigDecimal`, `visit_Date`, `visit_DateTime`, `visit_FalseClass`, `visit_Float`, `visit_NilClass`, `visit_Symbol`, `visit_Time`, `visit_TrueClass`, `visit_Set`
