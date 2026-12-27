# @blazetrails/state-machines-activerecord

State machines for Active Record models: each event saves the record in a transaction, and a
machine adds scopes, validation errors and an event attribute for forms. It is the port of the
Ruby
[state_machines-activerecord](https://github.com/state-machines/state_machines-activerecord)
gem 0.305.0, over [`@blazetrails/state-machines`](../state-machines/README.md).

## Install

```sh
pnpm add @blazetrails/state-machines-activerecord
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

await Vehicle.withState("idling").toA();
await Vehicle.withoutStates("parked").toA();
```

A model checked with `trails-tsc` does not need the `StateMachineMethods` line. `trails-tsc` reads
the state and event names from the string literals in the block and writes the line itself. It skips
a name that is not a literal. Write the line yourself for a machine that has one, and `trails-tsc`
leaves that machine alone.

`trails-tsc` reads one file at a time, so:

- Name `StateMachineMethods` in the model's own file. A line that extends a type imported from
  another file is not recognised, and the model gets a second line that may conflict with it.
- A subclass that adds to a machine from another file should give the machine's name. Without one,
  the machine is taken to be `state`, unless the subclass has its own line.
- If that machine has a `namespace` or an `attribute`, write the subclass's line yourself and leave
  out what it inherits: `Omit<StateMachineMethods<{ ... }>, keyof Vehicle>`.

A subclass that adds states or events gets their methods, and `isState` and `fireStateEvent` accept
the new names. `stateName` and `stateEvents()` keep the parent's names, because TypeScript does not
let a subclass widen what a member returns.

The model's constructor sets the initial states. Do not call `initializeStateMachines()`.

## Refuse direct writes

`directAssignment: "deny"` makes an event the only way to change the state through the model.
A different value raises `DirectStateAssignment`, from `state =`, `new`, `update`, an alias or an
enum's bang method:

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
