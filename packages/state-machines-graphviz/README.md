# @blazetrails/state-machines-graphviz

Draws state machines with [Graphviz](https://graphviz.org), as a port of the
[state_machines-graphviz](https://github.com/state-machines/state_machines-graphviz) gem 0.3.0 over
[`@blazetrails/state-machines`](../state-machines/README.md).

## Install

```sh
pnpm add --save-dev @blazetrails/state-machines-graphviz
```

Graphviz must be installed too, with its `dot` program on the `PATH`
([downloads](https://graphviz.org/download/)).

## In a trails app

Add `@blazetrails/state-machines-graphviz` to the `devDependencies` in `package.json`. A trails app
loads it at boot in development and test, after trailties, through `Bundler.require` in
`config/application.ts`. If you import it
there yourself, do so after `@blazetrails/trailties/all`: loaded before, it adds no task. Then draw
every machine of a class:

```sh
trails state-machines:draw CLASS=Vehicle
```

This writes `doc/state-machines/Vehicle_state.png`. The other settings are `TARGET` (the directory),
`FORMAT` (any format `dot` writes, such as `svg`), `FONT`, `ORIENTATION=landscape` and
`HUMAN_NAMES=true`. `CLASS` takes several classes, separated by commas.

Outside an app, load `@blazetrails/state-machines-graphviz/tasks/state-machines` in a Rakefile.
There, `FILE=./vehicle.ts,./car.ts` names the files to load first. A bare `vehicle.ts` is looked up
on the load path, not in the current directory, and raises `LoadError`. The task needs
`@blazetrails/rake`; the rest of the package works without it and without `@blazetrails/trailties`.

## In code

<!-- typecheck:setup
import { MacroMethods } from "@blazetrails/state-machines";
declare const Vehicle: typeof MacroMethods;
-->

```ts
import { Machine } from "@blazetrails/state-machines";
import { Graphviz, Renderer } from "@blazetrails/state-machines-graphviz";

await Graphviz.draw("Vehicle,Order", { path: "tmp", format: "svg" });

Machine.renderer = Renderer;
await Vehicle.stateMachine().draw({ orientation: "landscape", humanNames: true });
```

Without `path`, `name` or `format`, a drawing goes to `doc/state-machines/<class>_<machine>.png`. `format`
is any format `dot` writes. Importing the package does not change `Machine.renderer`.

## Differences from the gem

- The task is `state-machines:draw`, where the gem has `state_machines:draw`.
- Drawing is async, and a graph is built with `await Graph.new(name, options)`.
- Files go to `doc/state-machines`, where the gem uses `doc/state_machines`.
- A graph is a [`ts-graphviz`](https://www.npmjs.com/package/ts-graphviz) `Digraph`, not a
  `ruby-graphviz` graph. Read an attribute with `node.attributes.get("shape")`.
