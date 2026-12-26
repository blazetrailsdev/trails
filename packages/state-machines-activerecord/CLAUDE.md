# state-machines-activerecord — Claude guide

Rules that bind only inside `packages/state-machines-activerecord`. The core's rules in
[packages/state-machines/CLAUDE.md](../state-machines/CLAUDE.md) bind here too.

## The record's constructor sets the initial states

The gem overrides `initialize` and `init_with_attributes`. A JS constructor cannot be overridden
from a module, so `StateInitializer` marks the class, and the constructor of
`ActiveRecord::Base` (`packages/activerecord/lib/base.ts`) runs `initializeNewRecordStates` when
a class includes it, between the attributes and the caller's block. `activerecord` does not
import this package: it finds it at `TopLevel.StateMachines`.

## A machine may be declared before the schema loads

`columnsHash()` is empty until the first query loads the schema, where Ruby would query at the
`state_machine` line. So an integer column is found by the `decorateAttributes` block, which
runs once the types are known, and the schema default is read when a record is built. `SchemaDefaults`
overrides `loadSchemaBang`, as encryption does, to repeat the "different default" check then,
and to drop the integer type from a column that turns out not to be one.

## An enum predicate is found by what it reads

The gem asks `source_location` whether a predicate came from `enum`. JS has none, so
`isDefinedByEnum` looks for the method in an `EnumMethods` module among the ancestors, and
`isReadsOwnEnum` calls it on a probe to see which `<name>ForDatabase` it reads.

## `state?` with no argument

trails spells a generated attribute query `hasState`, and the machine's predicate is `isState`.
`includeAttributeQuery` puts the query under `isState` too, below the machine's helper, so
`isState()` answers as `state?` does.

## An `after_initialize` hook cannot fire an event

It runs in the constructor, and firing is async. `MachineWithTransientStateAttributeTest`
"should initialize state before after initialize" reads the state there instead.
