# @blazetrails/state-machines

State machines for any TypeScript class. It is the port of the Ruby
[state_machines](https://github.com/state-machines/state_machines) gem 0.306.0.

**Await every question about an event.** `canIgnite()` returns a promise, and a promise is
always truthy:

<!-- typecheck:setup
import type { StateMachineMethods } from "@blazetrails/state-machines";
declare const vehicle: StateMachineMethods<{ state: "parked" | "idling"; event: "ignite" }>;
-->

```ts
if (await vehicle.canIgnite()) {
  await vehicle.ignite();
}
```

TypeScript reports `if (vehicle.canIgnite())` as an error when the class is
[typed](#types).

## Install

```sh
pnpm add @blazetrails/state-machines
```

## Example

```ts
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods, type StateMachineMethods } from "@blazetrails/state-machines";

interface Vehicle extends StateMachineMethods<{
  state: "parked" | "idling" | "first_gear";
  event: "ignite" | "park" | "shift_up";
}> {}

class Vehicle {
  isSeatbeltOn = false;

  static {
    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      const { any } = machine;
      machine.beforeTransition({ from: "parked", to: any.except("parked") }, "putOnSeatbelt");
      machine.afterTransition({ on: "park" }, () => console.log("parked"));

      machine.event("ignite", (event) => {
        event.transition({ parked: "idling" }, { if: "hasKey" });
      });
      machine.event("shift_up", (event) => event.transition({ idling: "first_gear" }));
      machine.event("park", (event) => {
        event.transition({ from: ["idling", "first_gear"], to: "parked" });
      });

      machine.state("first_gear", (state) => {
        state.defineMethod("speed", () => 10);
      });
    });
  }

  constructor() {
    this.initializeStateMachines();
  }

  async hasKey() {
    return true;
  }

  putOnSeatbelt() {
    this.isSeatbeltOn = true;
  }
}

const vehicle = new Vehicle();
vehicle.isParked(); // true
await vehicle.ignite(); // the Transition, or false when refused
await vehicle.igniteBang(); // raises InvalidTransition: already idling
vehicle.igniteRefusal; // "noTransition"
```

A class needs two lines the gem does not: `extend(this, MacroMethods)`, because trails does
not add methods to every class, and `this.initializeStateMachines()` in the constructor, which
sets the initial states.

## What is async

| Async                                                 | Synchronous                       |
| ----------------------------------------------------- | --------------------------------- |
| `ignite()`, `igniteBang()`, `fireStateEvent()`        | `isParked()`, `isState("parked")` |
| `fireEvents()`, `fireEventsBang()`                    | `stateName`, `humanStateName`     |
| `canIgnite()`, `igniteTransition()`                   | `igniteRefusal`                   |
| `stateEvents()`, `stateTransitions()`, `statePaths()` | `initializeStateMachines()`       |

A guard or callback may be async, and is awaited. A dynamic `initial` and a state's `if`
matcher may not be, because a constructor runs them.

## Differences from the gem

| Ruby                                               | trails                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `state_machine :status, initial: :parked do … end` | `stateMachine("status", { initial: "parked" }, (machine) => { … })`    |
| `transition parked: :idling, if: :key?`            | `event.transition({ parked: "idling" }, { if: "isKey" })`              |
| `transition [:idling, :first_gear] => :parked`     | `event.transition({ from: ["idling", "first_gear"], to: "parked" })`   |
| `transition any - :parked => :parked`              | `event.transition({ from: event.any.except("parked"), to: "parked" })` |
| `before_transition parked: any, do: :check`        | `machine.beforeTransition({ from: "parked" }, "check")`                |
| `def speed` in a state block                       | `state.defineMethod("speed", function () { … })`                       |
| `if: "paid? && shipped?"` (Ruby source)            | not supported: a string names a method                                 |
| `super` in your own `def ignite`                   | `rbCallSuper(this, Vehicle.prototype.ignite, ...args)`                 |
| `validates :speed, **options` in a state block     | `state.validates("speed", { ...options })`                             |

State and event names keep the spelling you give them, because they are stored as data. The
methods made from them are camelCase: the state `first_gear` gives `isFirstGear()`.

A class that defines its own `ignite` keeps it. The generated method is not on a parent class,
so `super.ignite()` does not find it. Use `rbCallSuper` from
`@blazetrails/ruby-compat/include`, as in the table.

A state block adds its condition to the options object you pass, as the gem does to a Hash. Copy
an object that two state blocks share.

An `aroundTransition` method takes the block as its last parameter: `(block)` or
`(transition, block)`. A method with one parameter gets the block.

## Types

TypeScript cannot see methods whose names come from the machine. `StateMachineMethods` spells
them out:

<!-- typecheck:setup
import type { StateMachineMethods } from "@blazetrails/state-machines";
-->

```ts
interface Vehicle extends StateMachineMethods<{
  name: "alarm_state"; // default: "state"
  namespace: "alarm";
  action: "save"; // adds alarmStateEvent and alarmStateEventTransition
  state: "active" | "off";
  event: "enable" | "disable";
}> {}
```

`StateMachineClassMethods` does the same for the class.

An Active Record model checked with `trails-tsc` needs neither: see
[`@blazetrails/state-machines-activerecord`](../state-machines-activerecord/README.md#types).

## Testing your machines

`@blazetrails/state-machines/test-helper` has the gem's assertions, for Vitest:

<!-- typecheck:setup
import type { StateMachineMethods } from "@blazetrails/state-machines";
declare const vehicle: StateMachineMethods<{ state: "parked" | "idling"; event: "ignite" }>;
-->

```ts
import { assertSmRefused, assertSmTransition } from "@blazetrails/state-machines/test-helper";

await assertSmTransition(vehicle, "ignite", "idling");
await assertSmRefused(vehicle, "ignite", "noTransition");
```

## Entry points

- `@blazetrails/state-machines`: `MacroMethods`, `Machine`, `Integrations`, the errors and the
  types.
- `@blazetrails/state-machines/test-helper`: the assertions. Needs `vitest`.
