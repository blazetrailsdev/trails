# state-machines-diagram — Claude guide

Rules that bind only inside `packages/state-machines-diagram`. The core's rules in
[packages/state-machines/CLAUDE.md](../state-machines/CLAUDE.md) bind here too. The design is RFC
`0432-state-machines-gem-port` § 9.

## Only what Graphviz needs is ported

The package ports two gems, in part. From `state_machines-diagram` (`lib/diagram/`) it has the
builder, introspection, labels and conditions. The text renderer, the JSON and YAML documents, the
machine schema and its callback plan are left out. From `diagram` (`lib/diagrams/`) it has the state
diagram and the five files it stands on. The other seven diagram types are left out, so
`Base.fromH` knows only `state_diagram`.

## Building a diagram is async

`Builder#build` lists the callbacks that match a transition. It asks `Branch#matches`, which is async
in the core. No guard is evaluated. A mutex keeps overlapping builds on one builder apart, so each fills
its own diagram as the synchronous Ruby build does.

## A condition is never a constant

`Conditions.constant` finds guards such as `if: "false"` by parsing Ruby source. A string names a
method here, so `constant`, `evaluated` and `never?` are not ported.

## A function's label

The gem labels a Proc `lambda@file.rb:12`. `Method#sourceLocation` reads the place
through `node:inspector`, so the label is `lambda` for a native function and on a platform without
the inspector, unless `iseqLocationSetup` recorded the place.

## A diagram type registers itself in `collection`

`Base.fromH` searches `Base.subclasses`. JS keeps no such list, so a subclass is added when it
declares its first collection.
