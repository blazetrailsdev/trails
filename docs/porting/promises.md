# Promises and async blocks

## Every promise has an owner; async `initialize` is an awaited `static new` (RFC 0234)

An unawaited promise loses ordering, since the caller runs on before the work
finishes, and loses errors, since a rejection has no handler or an empty one.
**Every promise-valued expression is awaited, returned, an element of an array
handed to an awaited or returned `Promise.all` / `Promise.allSettled`, or owned
by a ruby-compat `Thread`.** There is no fifth shape and no receipt tag for one.

- **No `void <promise>`.** `no-floating-promises` runs with
  `ignoreVoid: false`.
- **No unawaited empty rejection handler.** `blazetrails/no-swallowed-rejection`
  reports a `.catch(fn)` or `.then(_, fn)` whose `fn` is empty or only returns a
  constant, unless the whole expression is awaited:
  `await p.catch(() => null)` is Ruby's `rescue nil`, and
  `p.catch(() => {})` as a statement is not. "Pre-observe now, await later"
  converges to awaiting in order, or to an awaited `Promise.allSettled` over
  the set with each rejection re-raised.
- **A sync caller of an async method becomes async**, up to the first caller
  that already is. Where Rails' entry point must stay synchronous, it raises
  when handed a promise; it never drops one. A member that is async only by
  accident of the port is made synchronous first, as Rails has it.
- **A callback boundary that cannot be awaited** (a Node `http` handler, a
  signal handler, an event listener) hands its rejection to a real handler
  that logs or re-raises, or runs the work on a `Thread`.
- **Background work is a `Thread`.** Where Rails runs work on a thread
  (`Thread.new`, a nio4r loop, a supervised process), the port constructs
  ruby-compat's `Thread` where Rails does. The `Thread` owns the promise and
  reports a raise as `report_on_exception` does; a waiter calls
  `thread.join()` / `thread.value()`.
- **A constructor creates no promise.**
  `blazetrails/constructor-creates-no-promise` reports a dropped, voided,
  stored or chained thenable, any `.then` / `.catch` / `.finally`, and an
  `async` IIFE inside a `constructor`. A constructor may create a `Thread`; it
  may not hold the `Thread`'s promise.
- **Async `initialize` is `protected constructor` + `static async new`.** The
  constructor holds the synchronous part of `initialize`; `static async new`
  builds the object with `rbClassNewInstance(this, ...args)` (MRI
  `rb_class_new_instance`, `vendor/ruby/v3.3.11/object.c:2158`), runs the async
  remainder in Rails' order, and returns it. Every caller writes
  `await Klass.new(...)`, the Rails call, and the protected constructor leaves
  no second spelling. A subclass inherits `new` through `this`, typed as
  itself; one whose `initialize` adds async work overrides `static async new`
  and calls `super.new(...)`. `@inlinedFrom` tags for segments that move into
  `static new` move with them. There is no `ready` field, no `whenReady()`, no
  factory under another name and no lazy first-call initialisation.

An `initialize` that is async on only some engines answers `T | Promise<T>`
from `static new`: `SQLite3::Statement.new` (`packages/sqlite3/lib/statement.ts`;
`vendor/sqlite3/v2.9.4/lib/sqlite3/statement.rb:28-37`), whose `prepare` is
synchronous on better-sqlite3 and async on expo-sqlite.

Scope: only a class whose `initialize` does async work. `ActiveRecord::Base`,
its models, and every class with a synchronous `initialize` keep a public
constructor and `new Klass`
([packages/activerecord/CLAUDE.md](../../packages/activerecord/CLAUDE.md#a-record-is-built-with-new-klass-only-inheritanceclassmethodsnew)).
A record class with async `initialize` work is an operator decision filed as a
story, not a `static new` on a record.

`pnpm parity:promises` holds the three rules at per-package `floating`,
`swallowed` and `constructor` marks, only-shrink with no reseed
([docs/parity-gates.md](../../docs/parity-gates.md)). An `eslint-disable`, a receipt
tag or a raised mark never closes a finding.

## A block that may return a promise is checked inline (`instanceof Promise`)

A Ruby method that yields and then uses the block's value has it when `yield`
returns. In trails the block may be `async`, so its value may be a promise, and
the method itself has to stay synchronous for the callers whose block is not.
Such a method checks for the promise in its own body and finishes the work in
`.then`, as `withRoleAndShard`
(`packages/activerecord/lib/connection-handling.ts`;
`vendor/rails/v8.1.4.1/activerecord/lib/active_record/connection_handling.rb`)
does:

```ts
const returnValue = fn();
return returnValue instanceof Promise ? returnValue.then(load) : load(returnValue);
```

There is no ruby-compat helper for this. Where the arms gate asks for a receipt,
the arm carries `@inventedArm if — PERMANENT`. A method that can be `async`
awaits its block instead. Existing sites with another spelling are not swept.

This is a genuine language shortcoming, ratified repo-wide by the operator on
2026-12-28; a new instance is not a new decision to argue.

## A thread-local block stack forks per async block (`IsolatedExecutionState.fork`)

Ruby's `thread_mattr_accessor` stores through `IsolatedExecutionState`, keyed
on `Thread.current`
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/isolated_execution_state.rb`),
so a block that pushes onto a thread-local stack and pops in `ensure`
(`Contexts.with_encryption_context`,
`vendor/rails/v8.1.4.1/activerecord/lib/active_record/encryption/contexts.rb:33-43`)
cannot interleave with a sibling. One trails `Thread` holds many in-flight
promises, and a thread-local read carries no signal of which sibling is
reading. So the block's entry opens the child context:
`IsolatedExecutionState.fork(key, block)` runs the block with its own dup of
that key's value, and `get` / `set` / `isKey` read through it. The `Thread`
context itself is unchanged, so a block queries on its opener's leased
connection. The one opening call carries `@inventedArm fork — PERMANENT`.

This is a genuine language shortcoming, ratified repo-wide by the operator
on 2026-11-05; a new instance is not a new decision to argue.

`ActionView::Base#_run` opens the same kind of context for the buffer, virtual
path and template it swaps around a template
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/base.rb:264-285`), so two
renders of one view in one `Promise.all` do not write into each other.

## An error subscriber may be async (`ErrorReporter#report`)

`ActiveSupport::ErrorReporter#report`
(`vendor/rails/v8.1.4.1/activesupport/lib/active_support/error_reporter.rb`)
finishes each subscriber before it calls the next, and a subscriber that writes
to a database or sends over HTTP answers a promise in trails. So `report`
answers `null`, or a `Promise<null>` when a subscriber answered a promise, and
**the caller awaits it**. `unexpected`, `handle`, `record` and a synchronous
`ExecutionWrapper.wrap` answer a promise in the same case. A rejection is
rescued as a raise is: logged with a logger, re-raised without one.

A caller Rails keeps synchronous, and whose answer cannot be a promise
(`Type::Json#deserialize`, a deprecation behavior, a log subscriber), checks
inline and gives the promise to a ruby-compat `Thread`:

```ts
const reported = ActiveSupport.errorReporter.report(e, { source });
if (reported instanceof Promise) new Thread(() => reported);
```

Ruled by the operator on 2027-01-01.

## A `direct` block may be async (`CustomUrlHelper#call`)

A Rails URL block reads an association where it stands
(`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/routing/route_set.rb:682-700`,
`CustomUrlHelper#call`), and an association read in trails is a promise. So a
`direct` block may be `async`: its helper then answers a promise of the URL,
and **the caller awaits it**, `await leafPath(leaf)`. A template awaits the call
a `<%= %>` tag makes, and each call that is a statement of a `<% %>` tag. A call
that is an argument needs its own `await`: `linkTo(await leafPath(leaf), …)`. A
synchronous block's helper still answers a string.

`CustomUrlHelper#call` checks for the promise inline, as § "A block that may
return a promise is checked inline" rules.

A `resolve` block has no helper of its own to await: `linkTo("x", record)`,
`redirectTo(record)` and `polymorphicPath(record)` reach it, and they answer a
string at once. So **a `resolve` block is synchronous**, and an async one raises
an `ArgumentError` that says so. Without the raise the URL would be
`[object Promise]`. The block reads values that are already loaded; where it
cannot, draw a `direct` route and pass the awaited URL. Permanent by the
operator's ruling (2026-12-28).
