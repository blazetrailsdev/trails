# state-machines — Claude guide

Rules that bind only inside `packages/state-machines`. The repo-wide rules are in the
root [CLAUDE.md](../../CLAUDE.md). The design is RFC `0432-state-machines-gem-port`.

## Ruby-source strings are not evaluated

In the gem, `if: :paid?` calls a method and `if: "paid? && shipped?"` evaluates a string of
Ruby. Node cannot evaluate Ruby ([docs/porting/runtime-facts.md](../../docs/porting/runtime-facts.md)),
so a string always names a method. `SyntaxValidator` (`syntax_validator.rb`) and
`EvalHelpers#validate_eval_string` are not ported, and the tests that evaluate a source
string are `PERMANENT-SKIP`.

## State and event names keep their Ruby spelling

A state name is stored in a column and an event name is in forms and transition tables, so
`first_gear` stays `first_gear`. Generated method names and option keys are camelCase:
`isFirstGear`, `shiftUp`, `ifState`. A generated method's name is `camelized()` of the name
Ruby builds from the machine, state, event and namespace.

## Everything that evaluates a guard is async

A guard may query the database, and an unawaited promise is truthy. So firing an event,
`canIgnite()`, `igniteTransition()`, `stateEvents()`, `stateTransitions()` and `statePaths()`
return promises, and guards are awaited one after another, in order. Never use `Promise.all`.
What a constructor runs stays synchronous: a dynamic `initial` or a state's `if` matcher that
answers a promise raises `ArgumentError`.

## `transition` takes its conditions as a second argument

One Ruby hash holds both `parked: :idling` and `if:`. Here the first argument holds the states
and the second the conditions, so a state may be named `on`. Matchers that are not strings use
`{ from, to }` or a `Map`.

## `method_missing` definers in this package

`StateContext` is a Proxy. It forwards an unknown call to the owner class with the state's
condition merged into its options, and it does not answer `then`.
