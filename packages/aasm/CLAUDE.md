# aasm — Claude guide

Rules that bind only inside `packages/aasm`. The repo-wide rules are in the root
[CLAUDE.md](../../CLAUDE.md). The design is RFC `0461-aasm-gem-port`.

## State and event names keep their Ruby spelling

They are stored in a column and in forms, so `filled_out` stays `filled_out`, and `currentEvent`
is `"fill_out!"` during a saved event. Generated method names, scopes, callback names and option
keys are camelCase. A generated method's name is `camelized()` of the name Ruby builds.

## Everything that runs a guard or callback is async

An unawaited promise is truthy, so a guard that is not awaited approves every transition.
Await guards and callbacks one after another, in order. Never use `Promise.all`. The invokers,
`State#fireCallbacks` and `Transition#isAllowed` answer a promise only when a callback did, so
that `enterInitialState`, which a constructor runs, can call them. It raises `ArgumentError`
when it gets one.

## What the gem keeps on the class for one event is forked

`run_without_validation!` and `Transition#failures` hold one record's values on the class. In
Ruby only another thread can see them; here any `await` lets another record in. Both are read
through `Fiber.fork` (`Base.SKIP_VALIDATION_KEY`, `Transition.FAILURES_KEY`). Never write the
class's configuration while an event runs.

## `afterCommit` uses the model's transaction

The gem uses `after_commit_everywhere` when it is installed, and otherwise warns and runs the
callback at once. trails always has `currentTransaction().afterCommit`, so
`aasmExecuteAfterCommit` calls it, and the warning is not ported.

Receipt: `PERMANENT`.

## When a subclass's machine is cloned

`ClassMethods[inherited]` clones the parent's store, as the gem does, when the subclass is
registered (`registerSubclass`, which every Active Record model runs). `class B extends A` alone
calls no hook, so the store of an unregistered plain subclass is cloned from its nearest ancestor
by `StateMachineStore.fetch(klass, true)`, when the subclass is first asked for its machine.

As in the gem, the clone shares its parent's `config` and each list of global callbacks the
parent already has, so a callback a subclass adds to one runs for the parent too.

## `method_missing` definers in this package

`DslHelper.Proxy` collects callbacks declared in an event or transition block, and sends any
other name to the event or transition: an attribute answers its value, a method can be called. It
does not answer `then`.
