# Runtime facts

## Runtime facts Node does not expose

Each of these is a Ruby or C-library fact with no Node source. They are
ratified here so no port re-derives them.

- **`fork`.** Ruby's `fork` copies the parent's heap; `child_process.fork`
  starts a fresh process. A Rails test that asserts on per-pid state after a
  fork is permanently unportable.
- **Ractors.** Ruby's `Ractor` runs Ruby code in parallel with an isolated
  heap and gates what it may read on `Ractor.shareable?`. A JS realm has no
  shareability predicate and a Worker shares no module state with its
  parent, so a Rails test that asserts on `Ractor.shareable?` or runs a
  client inside a `Ractor.new` block is permanently unportable.
- **Allocated-object count.** `Event#now_allocations`
  (`activesupport/lib/active_support/notifications/instrumenter.rb:229-236`)
  reads `GC.stat(:total_allocated_objects)`, which only grows. V8's heap
  statistics report occupancy, which a collection lowers. `nowAllocations`
  answers 0, the arm Rails takes where `GC.stat` has no such key.
- **Cumulative GC time.** `Event#now_gc` (`instrumenter.rb:219-227`) reads
  `GC.total_time`. Node delivers `gc` performance entries only after the event
  loop turns, so a read at `start!` and `finish!` of a synchronous block always
  differs by 0. `nowGc` answers 0, the arm Rails takes without
  `GC.total_time`.
- **A regex match timeout.** Ruby 3.2's `Regexp.timeout` bounds every match,
  and Rails sets it to 1s by default
  (`vendor/rails/v8.1.4.1/railties/test/application/configuration_test.rb:5176-5185`).
  V8 has no match timeout, so `Regexp.timeout` is not ported and both tests are
  permanently unportable.
- **Ruby's parser warnings.** `ruby -w` reports source-level warnings such as
  "assigned but unused variable" (`test_runner_test.rb:1183`). V8 emits no
  parser warnings, so the `-w` test is permanently unportable.
- **Arity -1.** `Function.length` cannot express a method that takes any number
  of arguments, so an assertion on `arity == -1` is dropped.
- **The errno behind a failed `IO#noecho`.** Node exposes termios only as
  `setRawMode`, and `stty` reports libc- and locale-dependent text, never the
  number. ruby-compat raises a bare `SystemCallError` where Ruby raises the
  specific `Errno` class. A native termios binding is not taken on.
- **A `self.new` that answers `nil` or `false`.** A JS constructor that returns
  a primitive answers `this` instead, so a Rails `self.new` ported as the
  constructor (RFC 0188) cannot answer `nil`: `DeprecationProxy`'s
  `return object unless object` (`deprecation/proxy_wrappers.rb:6-11`) and
  `TimeZone.new`'s unknown-name `self[name]` (`values/time_zone.rb:217-219`)
  drop that arm. An unknown zone name reaches `create`, which raises
  `TZInfo::InvalidTimezoneIdentifier`.
- **`eval` of generated Ruby.** An Erubi engine emits Ruby source, as the gem
  does, and Node has no Ruby evaluator. An erubi example that asserts only on
  `eval(engine.new(...).src)` (`vendor/erubi/1.13.1/test/test.rb:790`, and the
  `CaptureBlockEngine` rerun at `:902-1000`, whose `check_output` skips the src
  comparison, `:39-47`) is permanently unportable; `Buffer`'s runtime is pinned
  by `capture-block.trails.test.ts` instead.
- **A Marshal blob written by Ruby.** `Marshal.load` of a stream a Ruby process
  dumped (`activerecord/test/cases/marshal_serialization_test.rb:18-57`, its
  Rails 6.1 / 7.1 fixtures) is out of scope: the stream carries Ruby class
  paths and ivar layouts no trails object reproduces.
- **A constant's source location.** `Module#const_source_location`
  (`vendor/ruby/v3.3.11/object.c:2756`) answers the file and line that defined a
  constant. JS records neither for a binding, so `constSourceLocation` answers
  the empty array for every defined constant, Ruby's answer for one defined in
  C. `Zeitwerk::Cref#location` is then `nil`, and the loader logs "(unknown
  location)".
- **`initialize` on an allocated receiver.** See docs/porting/class-model.md § "A revived object copies a
  constructed instance".

- **A non-V8 stack.** `Location` reads V8 `at …` frames and SpiderMonkey /
  JavaScriptCore `name@url:line:col` frames, so `excBacktraceLocations` answers
  frames on all three engines. The playground loads each compiled template as
  a `blob:` module, since JavaScriptCore drops the `sourceURL` of `new Function`
  and `eval` code, so a template's frame maps back to its line on all three.
  `Command.FILE_REGEXP` still reads V8 frames only, so off V8
  `Thor::Command#handle_argument_error?` hands every arity-like
  `ArgumentError` to `handle_argument_error`: `sans_backtrace` is empty, which
  is the usage error, the answer for a CLI user. Ruby-compat's own send frames
  are dropped by the same reader, as `vm_call_opt_send` pushes none.

- **A JS thread blocked in a synchronous engine call.** SQLite3's
  `busy_handler_timeout=` releases the GVL while it waits, so another Ruby
  thread runs (`test_busy_handler_timeout_releases_gvl`,
  `vendor/sqlite3/v2.9.4/test/test_integration_pending.rb:116-179`). A
  synchronous engine (better-sqlite3, node:sqlite) waits inside `step` on the
  one JS thread, so nothing else runs until it returns.
- **A signal that interrupts zlib.** MRI's zlib can return before the stream is
  done when a signal interrupts the thread that is compressing (ruby/zlib#49).
  Node runs a signal listener on a later event-loop turn, so nothing interrupts
  a synchronous zlib call. dalli's test for this
  (`vendor/dalli/v5.5.0/test/test_compressor.rb:53-70`) skips itself on any
  engine but MRI.
- **The VM's arity check.** Ruby raises `ArgumentError` for a surplus
  positional before a method body runs (`argument_arity_error`,
  `vendor/ruby/v3.3.11/vm_args.c:800`); TypeScript rejects the call at compile
  time and JS passes it through at run time. A Rails test asserting that raise
  (`test_raise_if_bind_params_not_an_array`,
  `vendor/sqlite3/v2.9.4/test/test_statement.rb:497-509`) is permanently
  unportable, and no method grows a runtime arity guard for it.
- **`sqlite3_interrupt` on a binding that does not expose it.**
  `SQLite3::Database#interrupt` is an unconditional `sqlite3_interrupt`
  (`vendor/sqlite3/v2.9.4/ext/sqlite3/database.c:552-561`). libsql and
  expo-sqlite expose it; better-sqlite3, node:sqlite and bun:sqlite do not,
  so on those engines `interrupt` raises `NotImplementedError`, as the gem's
  other unbound arms do.
- **A user-defined function on a binding that cannot register one.**
  `SQLite3::Database#define_function_with_flags` is an unconditional
  `sqlite3_create_function` (`vendor/sqlite3/v2.9.4/ext/sqlite3/database.c:507-540`).
  better-sqlite3 and node:sqlite expose it; libsql's `Database#function`
  throws "not implemented", and expo-sqlite and bun:sqlite have no
  user-function API, so on those engines `defineFunctionWithFlags` raises
  `NotImplementedError`.
- **Turning DQS off on bun:sqlite.** `strict: true` disables double-quoted
  string literals through `SQLITE_DBCONFIG_DQS_DDL` / `_DML`
  (`vendor/rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/sqlite3_adapter.rb`'s
  `configure_connection`). bun:sqlite exposes no `sqlite3_db_config`, so on
  that engine a double-quoted string literal is always accepted.

- Package-specific facts:
  [activerecord](../../packages/activerecord/CLAUDE.md#a-classmethodsnew-that-runs-after-super-deduplicable)
  (`Deduplicable`, SQLite's DQS setting),
  [activesupport](../../packages/activesupport/CLAUDE.md#isolationsubprocessrun_in_isolations-child)
  (`Isolation`), [rake](../../packages/rake/CLAUDE.md#rubys-main-object-rakedsl)
  (`main`), and wasm-vips `Image` deletion in
  [packages/image-processing/CLAUDE.md](../../packages/image-processing/CLAUDE.md#a-wasm-vips-image-is-freed-by-delete-only).

A test that depends on one of these ports the assertions that do not, and parks
the rest as `it.skip` under a `PERMANENT-SKIP:` line citing this section.

## A boot-time file load is an awaited step (`nokogiri/extension`, mail's `unicode_tables`)

Two synchronous Ruby loads are ported as awaited steps at boot, the shape of
packages/activerecord/CLAUDE.md § "An adapter file is loaded by an awaited
step". One is
`nokogiri/extension.rb`'s load of the native extension,
`Nokogiri.loadPath["nokogiri/extension"]`, which seats libxml2-wasm's
bindings on `Nokogiri.LibXml2` so no top-level await sits in the boot graph
(`action_view.require_nokogiri`). Code outside a booted application,
html-sanitizer, actiontext or turbo used as a library among it, awaits that
load itself before its first parse, as tests do in a setup file; an unawaited
read is a plain `TypeError` at the call site.

The other is the `File.open(filename, 'rb')` read in mail's
`UnicodeDatabase#load` (`vendor/mail/2.9.0/lib/mail/multibyte/unicode.rb:354-358`):
`Mail.loadPath["mail/multibyte/unicode_tables"]` reads `unicode_tables.dat`
once and seats the bytes, and `load` stays synchronous
(`action_mailer.require_mail_unicode_tables`). A module-level `await` in
actionpack's cyclic graph never settled in Safari 18. `@blazetrails/mail`
used outside a booted application awaits that load before its first
`Mail::Multibyte` call, as its test setup file does; unawaited, `load` raises
Rails' `IOError` "Couldn't load the Unicode tables for UTF8Handler".

An application's `require "opentelemetry-sdk"`, which defines the constant
`Dalli::Instrumentation.tracer` tests for
(`vendor/dalli/v5.5.0/lib/dalli/instrumentation.rb`), has the same shape:
`Dalli.loadPath["@opentelemetry/api"]` seats `OpenTelemetry`. As in Ruby the
application runs it, in an initializer before its first request to memcached,
and a missing package raises there. Unawaited, dalli does not trace.

A parse with `DTDLOAD` needs the same step. libxml2 opens the external DTD
with a synchronous `fopen` from inside the parse (`xmlFileOpenSafe`, libxml2
2.15.1 `xmlIO.c:902-930`), and nokogiri then reads it off the document
(`vendor/nokogiri/v1.19.7/ext/nokogiri/xml_node.c:918-934`). The caller runs
the parse inside `await Nokogiri.LibXml2.preloadInputFile(parse, ...filenames)`,
which reads each file (the system id resolved against the document's URL), then
calls `parse` synchronously and returns its result. A local external entity of
a SAX parse with `replaceEntities` takes the same step. The caller names the entity files: the library does not find them from the document. To parse a file, wrap `parseWith` of an awaited `ParserContext.file`, since `Parser#parseFile` is async. The bytes serve every
open `parse` makes and are dropped when it returns or raises, whether or not
libxml2 opened them, so no other parse can read them and each parse reads the
file again, as in C. Outside it, the DTD or entity is missing, as an unreadable
file is in Ruby.
