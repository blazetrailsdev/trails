# Dispatch by name and Ruby protocol methods

## A dispatch by name is spelled directly (`send`, `public_send`)

`rbFSend` is the port of `Kernel#send` and `#public_send`
(`rb_f_send`, `vendor/ruby/v3.3.11/vm_eval.c:1330`; `rb_f_public_send`,
`:1350`), and it stays — but they are the last
shape to reach for, not the first. A string-keyed send throws away everything
the call site knew: no TS type checks the receiver or the target, the Ruby name
has to be guessed into a TS spelling (`camelized`, `writerSpelling` and
`RELOPS` inside `sendInternal`, `packages/ruby-compat/lib/object.ts`), and a
direct property read becomes a prototype walk plus a table lookup. So:

**Write the member call directly.** Wherever the name is known where the call
is written, spell it — `app.call(env)`, with `app` typed. The one exception
is a receiver whose type admits a JS function, such as a Rack app typed
`RackApp` or a block: there `x.call(env)` is `Function.prototype.call`, which
takes `env` as `this`, so Ruby's `x.call(...)` is `rbProcCall(x, ...)`. It
applies a function directly and calls anything else's own `call`, and the
call gates credit it as `call`. Where the type admits no function, write the
member call. An `rbFSend` with a
string literal for a name, or one standing in for a cast the author did not
want to write, is a direct call with the types discarded. This is not a
preference between shapes: it is the answer at nearly every call site in the
repo that reaches for a send today, and "the Rails body says `send`" is not a
reason to keep one where Rails' own name is a literal.

Two fallbacks exist, and both are last resorts:

- **An explicit registry**, where the name genuinely varies at run time but its
  set is closed — a format, a pragma, a config option, an association's writer,
  a visitor's node kind, a Thor instruction. A registry is a declared map from
  the Ruby-visible name to a real, typed function, read at the call site;
  ruby-compat's own `OBJECT_METHOD_TABLE` and `TEMPORAL_METHOD_TABLE`
  (`packages/ruby-compat/lib/object.ts`) are that shape. Reach for it only once the
  direct spelling is genuinely impossible, and keep it module-private where
  nothing outside the file reads it — a table is extra surface like any other
  name, and a registry written where a direct call would have done is its own
  invented indirection (CLAUDE.md § "Fidelity is the job").
- **`rbFSend`**, where the dispatched name is
  caller-supplied and the set it comes from is open — extended by application
  code, so no table the framework writes can enumerate it. `Object#try`'s
  `public_send(*args, &block)`
  (`vendor/rails/v8.1.4.1/activesupport/lib/active_support/core_ext/object/try.rb:14-15`)
  takes any name its caller passes. `MimeResponds::Collector#any`'s
  `args.each { |type| send(type, &block) }`
  (`vendor/rails/v8.1.4.1/actionpack/lib/action_controller/metal/mime_responds.rb:262-264`)
  dispatches a registered Mime symbol, and `Mime::Type.register` appends to
  `SET` at run time
  (`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/http/mime_type.rb:186-193`),
  which is why the collector is a Proxy in the first place (§ "Ruby protocol
  methods with a different JS mechanism"). `Channel::Base#dispatch_action`'s
  `public_send action, data`
  (`vendor/rails/v8.1.4.1/actioncable/lib/action_cable/channel/base.rb:295-301`)
  dispatches a client-supplied string gated by `action_methods`, which is the
  USER subclass's public instance methods less `Base`'s (`:129-135`) — a set
  the framework cannot see. A gate on a set application code supplies is not a
  table trails can write, so the send IS the ported method, and it stays.

Two corollaries:

- **Do not widen the send machinery's name guessing** to make one new call site
  work. A snake_case Ruby name, an `is…`-spelled predicate, a writer spelling,
  a Ruby operator name — each is a reason to spell that call site directly, not
  to teach `sendInternal` another heuristic for every receiver in the repo.
- **A story does not propose a send.** When filing or sizing work, name the
  direct call in the acceptance criteria. Finding an `rbFSend` next to your
  work is a reason to converge it (CLAUDE.md § "A documented deviation is debt, not
  permission"), not to match it.

One gate holds the line. `pnpm parity:api:sends` counts, per non-test file,
the sends whose name argument is a string literal, and fails on any file above
its count at the merge-base with `origin/main` — only-shrink, with no mark file
to seed or tighten, on trails#9129's reasoning that the base tree IS the mark.
It is a floor, not the rule: it is line-based, so a name on a continuation
line is uncounted, as is one whose receiver nests parentheses more than one
deep, and a computed name it never sees is still governed by the order above.

The call gate holds the order too. For the call SET, `extract-ts-api.ts`
does not credit `rbFSend(recv, "literalName")` as a call to `literalName`
(`collectCalls`), so a literal-name send leaves the Rails call missing in
`parity:api:calls` until the body spells it; a send that must stay carries
`@missingRailsCall`. The ARGUMENT stream records the site under `rbFSend`,
with the receiver and the name occupying argument slots. A computed name is
credited as Ruby's own `send` / `publicSend`, and both sit in `SKIP_CALLS`
(`packages/parity/lib/api-compare/lint-calls.ts`), so a send converged onto a direct call
or a registry needs no baseline row and no `@missingRailsCall` receipt.

## Ruby protocol methods with a different JS mechanism

Five Ruby protocol names are neither portable by name nor meaningless: JS has
the capability, in a different place. Each is decided here, and each but
`hash` / `eql?` is its own `SKIP_GROUPS` entry in
`parity/conventions.ts`:

- **`is_a?` / `kind_of?` — `instanceof`.** JS customises it with
  `static [Symbol.hasInstance]` on the class tested _against_, so
  `TimeWithZone#is_a?(Time)` (`time_with_zone.rb:511-513`) ports as a hook on
  `Time`, not a method on `TimeWithZone`. Skipped for name scoring. The one TS
  member, `Duration#isA`, answers `this instanceof klass` where Rails'
  `duration.rb:330-332` answers `value.is_a?(klass)`, and is filed for
  convergence.
- **`hash` / `eql?` — live, scored by their consumers.** `Map` and `Set` call no
  hook, but ruby-compat's `rbHash` and `rbEqual` dispatch to a TS `hash()` /
  `eql()`, and so do `Deduplicable#deduplicate` and the preloader's batch
  grouping (`associations/preloader/batch.ts`). The members are not dead code,
  and they are scored by name like any ported method: `hash` is `hash`, `eql?`
  is `eql`.
- **`method_missing` / `respond_to_missing?` / `respond_to?` — per class.**
  `respond_to?` is `rbObjRespondTo`, a function; `in` cannot see a name a
  `respond_to_missing?` answers. A class that overrides `respond_to?` spells
  the override `isRespondTo` (the `is*` spelling for a predicate whose bare
  camel name is taken), and `rbObjRespondTo` dispatches to that name only:
  `respondTo` is `ActionController::MimeResponds#respond_to`
  (`mime_responds.rb:211`), a different Rails method, and a controller's
  `respond_to?` must not negotiate a format. activerecord § "Records are not Proxies"
  decides records; every other Rails definer is decided per class from this
  table:

The per-class status of every Rails definer is the table in
[docs/method-missing-definers.md](../../docs/method-missing-definers.md).

Rules that apply across the table:

- A Proxy row whose Ruby class also defines `respond_to_missing?` forwards a
  name only when that predicate answers it (`broadcast_logger.rb:221-236`): a
  `typeof x.m === "function"` probe is JS's `respond_to?`, so handing every
  name a raising function would turn Ruby's skipped arm into a raise. The
  `method_missing` `super` arm stays in the port; an unanswered name reads
  `undefined`, and calling it is a `TypeError` where Ruby raises
  `NoMethodError`.
- A Proxy spliced into a prototype chain wraps `Object.create(parent)`, not the
  parent prototype itself, so `instanceof` the parent keeps working.
- Where the trap answers `…?` names (`mime_type.rb:336-346,379-385`,
  `hash_with_indifferent_access.rb:93-104`), it reads an `is…` name that missed
  the class as the Ruby predicate `foo?` (`isUrlEncodedForm` is
  `url_encoded_form?`), skipping `KERNEL_METHODS` / `PROTOCOL_PROBES`; a defined
  predicate is found before the trap, as Ruby finds `html?` before
  `method_missing`. Thor's HWIA reads a missed name as `self[method]` with
  Ruby truthiness, and a missed assignment as `[]=` (so a frozen hash raises
  `FrozenError`); its one-argument compare arm is reached only by `rbFSend`.
- A `Proxy (misses only)` row reaches `method_missing` only for a name the
  object does not already answer, so a builder tag named `constructor`,
  `toString` or `append` is written `xml.tagBang(name)`, Ruby's `tag!`.
- Class-specific rules for a row live in its package's `CLAUDE.md`, under
  "`method_missing` definers in this package" (activerecord, actionpack,
  activestorage, image-processing, mini-magick, trailties).
- A "named method, no trap" row answers only an explicit `methodMissing` call.
  A "nothing" row with a dispatch-dependent Rails test is a gap, filed against
  its package; the rows are decided per class, not ratified.
- A class-level pair `extend`ed onto a class (`dynamic_matchers.rb`, `action_mailer/base.rb`,
  `railtie.rb:215-229`) is a Proxy spliced into the static prototype chain
  directly above `Base` / `Trailtie`: it forwards only a read that missed every
  class below it, and only a name `respond_to_missing?` claims. `Trailtie`'s
  answers an instance attribute's value, and forwards a write the instance has a
  writer for (`Dotenv.Trails.files = [...]`). The name is
  untyped (a static `findBy${string}` index signature breaks subclass
  assignability), so a call site reaches it through a cast, and `in` still
  cannot see it. `Function.prototype.call` answers `call` before the trap can,
  so `Engine` forwards that one name with an explicit `static call`.

## A private generator may stand in for a block (`find_routes`, `match_route`)

A Ruby block ports as a trailing block parameter, marked with ruby-compat's
`block()` where it rides at the end of a `*args` splat and read back with
`rbBlockGivenP`; a public method Rails lets run blockless answers `toEnum`
there, as `enum_for` does. One case has no callback shape: a block whose body
takes a non-local `return` or `next`, or an `await`
(`Journey::Router#serve` over `recognize`,
`actionpack/lib/action_dispatch/journey/router.rb:30-98`). There the yielding
method is a JS generator and the block body is the caller's `for…of` body.
**Only a TS-`private` or `@internal` method may do this**, so a generator never
reaches public API; `parity:api:blocks` credits a non-public generator's
`yield` as its block and still flags a public one.

The builder gem is the one exception to `block()`: a `.builder` template's
blocks (`xml.p(() => …)`, `tag!`, `declare!`, `XmlEvents`) are plain trailing
functions, read off the end of the argument list by `typeof`, because a tag's
`*args` hold no other function.
