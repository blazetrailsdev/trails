# @blazetrails/state-machines-activerecord

State machines for Active Record models: each event saves the record in a transaction, and a
machine adds scopes, validation errors and an event attribute for forms. It is the port of the
Ruby
[state_machines-activerecord](https://github.com/state-machines/state_machines-activerecord)
gem 0.305.0, over [`@blazetrails/state-machines`](../state-machines/README.md).

## Install

```sh
pnpm add @blazetrails/state-machines @blazetrails/state-machines-activerecord
```

## Example

```ts
import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods, type StateMachineMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-activerecord";

interface Vehicle extends StateMachineMethods<{
  state: "parked" | "idling";
  event: "ignite" | "park";
  action: "save";
}> {}

class Vehicle extends Base {
  static {
    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      machine.event("ignite", (event) => event.transition({ parked: "idling" }));
      machine.event("park", (event) => event.transition({ idling: "parked" }));
      machine.afterTransition({ on: "ignite", afterCommit: true }, "notifyDriver");
    });
  }

  async notifyDriver() {}
}

const vehicle = await Vehicle.createBang();
await vehicle.ignite(); // saves; false when refused
await vehicle.parkBang(); // raises InvalidTransition when refused

vehicle.stateEvent = "ignite"; // fires on the next save
await vehicle.save();

await Vehicle.withState("idling");
await Vehicle.withoutStates("parked");
```

The model's constructor sets the initial states. Do not call `initializeStateMachines()`.

## What is async

Firing an event saves the record, so `ignite()`, `igniteBang()` and `forceStateBang()` are async, as
are `canIgnite()` and the other questions about an event. The scopes and `isParked()` are
synchronous. The full list is in the
[core README](../state-machines/README.md#what-is-async).

## Differences from the gem

The block syntax differs as in the [core README](../state-machines/README.md#differences-from-the-gem).
For Active Record:

| Ruby                                               | trails                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `state_machine initial: :parked` on any model      | `extend(this, MacroMethods).stateMachine({ … })`                     |
| `Vehicle.with_state(:parked, :idling)`             | `Vehicle.withState("parked", "idling")`                              |
| `after_transition on: :ignite, after_commit: true` | `machine.afterTransition({ on: "ignite", afterCommit: true }, …)`    |
| `direct_assignment: :deny`                         | `directAssignment: "deny"`                                           |
| an event fired in `after_initialize`               | not supported: the hook runs in the constructor, and firing is async |

## Types

A model checked with `trails-tsc` does not need the `StateMachineMethods` line. List both
`@blazetrails/state-machines` and `@blazetrails/state-machines-activerecord` in the app's
`package.json`: each registers its part. `trails-tsc` reads the state and event names from the
string literals in the block and types:

- the instance methods, such as `ignite()` and `isParked()`;
- the class methods `humanStateName` and `humanStateEventName`, named after the machine;
- the scopes `withState`, `withStates`, `withoutState` and `withoutStates`, on the class and on a
  relation. They take the machine's state names, and follow its `plural`.

It does not declare a member the model already has. It skips a name that is not a literal. Write the
line yourself for a machine that has one, and `trails-tsc` keeps your line. Name
`StateMachineMethods` in the model's own file: a line that extends a type imported from another file
is not recognised, and the model gets a second line that may conflict with it.

A subclass may reopen its parent's machine, in the same file or another one. As at run time, a call
with no name reopens the parent's first machine, and a named one keeps that machine's `namespace`,
`attribute` and `action`.

A subclass that adds states or events gets their methods, and `isState` and `fireStateEvent` accept
the new names. `stateName` and `stateEvents()` keep the parent's names, because TypeScript does not
let a subclass widen what a member returns.

## Refuse direct writes

`directAssignment: "deny"` makes an event the only way to change the state through the model.
A different value raises `DirectStateAssignment`, from `state =`, `new`, `update`, an alias or an
enum's bang method:

<!-- typecheck:skip -->

```ts
this.stateMachine({ initial: "parked", directAssignment: "deny" }, (machine) => { … });

vehicle.state = "idling"; // raises DirectStateAssignment
await vehicle.forceStateBang("parked"); // repairs data: saves, but fires no event
```

Permit `state_event` in a form, not `state`. To deny it for every machine, set
`ActiveRecord.directAssignment = "deny"` before the models load. `updateColumn`, `updateAll` and
SQL are not checked.

## State columns

| Column                    | What the attribute reads                                                  |
| ------------------------- | ------------------------------------------------------------------------- |
| string                    | the state's name or value                                                 |
| integer                   | the state's name; the column holds its position, or the `value:` you give |
| integer with a Rails enum | the enum's label. The machine's own methods get a prefix: `isStatusPaid`  |

A state you add in the middle of an integer machine renumbers the ones after it. Give each state
a `value` when rows exist. `ActiveRecord.autoConvertIntegerStateAttributes = false` keeps the raw
integers.

With no `initial`, a column default that names a state is the initial state.
