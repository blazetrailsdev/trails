# @blazetrails/state-machines-graphviz

Draws state machines with [Graphviz](https://graphviz.org), as a port of the
[state_machines-graphviz](https://github.com/state-machines/state_machines-graphviz) gem 0.3.0 over
[`@blazetrails/state-machines`](../state-machines/README.md).

## Install

```sh
pnpm add @blazetrails/state-machines-graphviz
```

Graphviz must be installed too, with its `dot` program on the `PATH`
([downloads](https://graphviz.org/download/)).

## In a trails app

Import the package in `config/application.ts`, then draw every machine of a model:

```sh
trails state-machines:draw CLASS=Vehicle
```

This writes `doc/state-machines/Vehicle_state.png`. The other settings are `TARGET` (the directory),
`FORMAT` (any format `dot` writes, such as `svg`), `FONT`, `ORIENTATION=landscape` and
`HUMAN_NAMES=true`. Outside an app, `FILE=vehicle.ts` names the files to load.

## In code

```ts
import { Machine } from "@blazetrails/state-machines";
import { Graphviz, Renderer } from "@blazetrails/state-machines-graphviz";

await Graphviz.draw("Vehicle,Order", { path: "tmp", format: "svg" });

Machine.renderer = Renderer;
await Vehicle.stateMachine().draw({ orientation: "landscape", humanNames: true });
```

Importing the package does not change `Machine.renderer`.

## Differences from the gem

- Drawing is async, and a graph is built with `await Graph.new(name, options)`.
- Files go to `doc/state-machines`, where the gem uses `doc/state_machines`.
- A graph is a [`ts-graphviz`](https://www.npmjs.com/package/ts-graphviz) `Digraph`, not a
  `ruby-graphviz` graph. Read an attribute with `node.attributes.get("shape")`.
