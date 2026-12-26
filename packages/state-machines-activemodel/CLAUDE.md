# state-machines-activemodel — Claude guide

Rules that bind only inside `packages/state-machines-activemodel`. The core's rules in
[packages/state-machines/CLAUDE.md](../state-machines/CLAUDE.md) bind here too.

## The model's constructor sets the initial states

The gem overrides `initialize` from an included module. A JS constructor cannot be overridden
that way, so `defineStateInitializer` includes `StateInitializer`, and the constructor of
`ActiveModel::Model` (`packages/activemodel/lib/model.ts`) runs `initializeStates` when a class
includes it. `activemodel` does not import this package: it finds it at
`TopLevel.StateMachines`, so a model without a machine pays one property read.
