# @blazetrails/state-machines-activemodel

State machines for Active Model classes: validation, translated names and errors, and
callbacks on an event. It is the port of the Ruby
[state_machines-activemodel](https://github.com/state-machines/state_machines-activemodel)
gem 0.300.0, over [`@blazetrails/state-machines`](../state-machines/README.md).

An Active Record model needs
[`@blazetrails/state-machines-activerecord`](../state-machines-activerecord/README.md)
instead, which includes this package.

## Install

```sh
pnpm add @blazetrails/state-machines-activemodel
```

## Example

```ts
import { Attributes, Model } from "@blazetrails/activemodel";
import type { AttributesClassHalf } from "@blazetrails/activemodel/attributes";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { MacroMethods, type StateMachineMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-activemodel";

interface Vehicle extends StateMachineMethods<{
  state: "parked" | "first_gear";
  event: "shift_up";
}> {}

class Vehicle extends Model {
  declare speed: number | null;
  declare static attribute: AttributesClassHalf["attribute"];

  static {
    include(this, Attributes);
    this.attribute("state", "string");
    this.attribute("speed", "integer");

    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      machine.event("shift_up", (event) => event.transition({ parked: "first_gear" }));
      machine.state("first_gear", (state) => {
        state.validates("speed", { numericality: { greaterThan: 0 } });
      });
    });
  }
}

const vehicle = new Vehicle();
vehicle.isParked(); // true
await vehicle.shiftUp();
await vehicle.isValid(); // false: speed is not a number
```

The model's constructor sets the initial states. Do not call `initializeStateMachines()`.

## What is async

Firing an event and `isValid()` are async, as is every question about an event, such as
`canShiftUp()`. `isParked()` and the translated names are synchronous. The full list is in the
[core README](../state-machines/README.md#what-is-async).

## Differences from the gem

The block syntax differs as in the [core README](../state-machines/README.md#differences-from-the-gem).
`validates :speed, numericality: true` in a state block is
`state.validates("speed", { numericality: true })`.

## Translations

The error messages and names come from `I18n`, under `activemodel.state_machines`:

```yaml
en:
  activemodel:
    state_machines:
      vehicle:
        states:
          parked: "Parked up"
        events:
          shift_up: "Shift up"
```
