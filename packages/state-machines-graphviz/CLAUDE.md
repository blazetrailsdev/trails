# state-machines-graphviz — Claude guide

Rules that bind only inside `packages/state-machines-graphviz`. The core's rules in
[packages/state-machines/CLAUDE.md](../state-machines/CLAUDE.md) bind here too. The design is RFC
`0432-state-machines-gem-port` § 9.

## `ruby-graphviz` is GPL-2.0: do not read its source

`StateMachines::Graph` subclasses `GraphViz` from `ruby-graphviz`. `lib/graphviz/graph-viz.ts` stands in
for that class over `ts-graphviz` (MIT). It has only the methods `Graph` calls, and comes from the
gem's own MIT tests and Graphviz's documentation. Never vendor, read or copy `ruby-graphviz`.

## The tests need `dot`

32 of the upstream tests write a file with Graphviz, so they fail without it. CI installs it in
`.github/actions/activestorage-media-binaries`.
