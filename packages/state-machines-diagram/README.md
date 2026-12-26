# @blazetrails/state-machines-diagram

Turns a state machine into a diagram held as data: states, labelled transitions, guards and
callbacks. It ports the parts of the
[state_machines-diagram](https://github.com/state-machines/state_machines-diagram) gem 0.4.0 and the
[diagram](https://github.com/seuros/diagram-ruby) gem 0.4.0 that a renderer needs, over
[`@blazetrails/state-machines`](../state-machines/README.md).

## Install

```sh
pnpm add @blazetrails/state-machines-diagram
```

## Example

```ts
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { Builder } from "@blazetrails/state-machines-diagram";

class Door {
  static {
    extend(this, MacroMethods).stateMachine({ initial: "closed" }, (machine) => {
      machine.event("open", (event) => event.transition({ closed: "open" }, { if: "isUnlocked" }));
      machine.afterTransition({ on: "open" }, "beep");
    });
  }
}

const machine = extend(Door, MacroMethods).stateMachine();
const diagram = await new Builder(machine).build();
diagram.states.map((state) => state.id); // ["closed", "open"]
diagram.transitions[0].guard; // "isUnlocked"
diagram.transitions[0].action; // "beep"
```

`build()` is async. `buildState(state)`, `buildEvent(event)` and `buildBranch(branch, event)` draw one
part of the machine. After a build, `builder.stateMetadata` and `builder.transitionMetadata` hold what
the diagram cannot, such as which state is initial and the callbacks in the order they run.

`new Builder(machine, { humanNames: true })` labels states and events with their human names.

## A diagram as JSON

`diagram.toJSON()` answers a JSON string, and `StateDiagram.fromJson(json)` checks it and builds the
diagram again. Its keys are camelCase, so the Ruby gem does not read it.

## Differences from the gem

- The text, JSON, YAML and machine-schema renderers are not ported, nor are the other diagram types.
- A guard or callback written as a function is labelled with its file and line, as in the gem, only
  where Node's inspector can be read. Elsewhere, as in a browser, the label is `lambda`.
