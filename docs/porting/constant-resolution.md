# Constant resolution

## Call-time constant resolution (Ruby autoload → ES imports)

Ruby resolves a constant named inside a method body when the method **runs**,
and Zeitwerk autoloads the file at that moment. So `contexts.rb:36` can name
`EncryptingOnlyEncryptor` and `config.rb` can name `DerivedSecretKeyProvider`
without either file taking a load-order dependency on them.

**ESM already does this inside a function body, so a plain `import` is the
default.** An import binding is live: it is read when the expression runs, not
when the module is evaluated. So `import { Not } from "./unary.js"` named
inside a method is resolved at call time — what Zeitwerk's autoload buys Rails
— and it stays correct when the two modules sit in a cycle, because the method
runs long after both bodies have finished. Lean on ES imports and exports.

The `import` _edge_ is eager even though the read is not, and that matters for
a read evaluated **while the module body runs**. Four shapes do that, and a
class body is two of them:

- an `extends` clause;
- a **static field initializer** (`static x = Other.y`), which runs when the
  class definition is evaluated — so the `static x = x` of docs/porting/modules.md § "Module mixins"
  is a module-eval read, not a deferred one;
- a top-level call, `include(Base, ActiveRecord.Scoping)` among them;
- a top-level `new` or `const`.

When such an edge closes a cycle whose participants include a
`class Sub extends Super`, entering the graph at `super.ts` evaluates `Sub`
with `Super` still in TDZ and the module throws
`Cannot access 'Super' before initialization`. An instance field initializer is
not one of these: it runs per construction, so it is deferred.

A TypeScript type position (`T extends Nodes.X`, `: Nodes.X`) is erased and
costs no edge, so it is an `import type`.

Measured on 2026-10-22, 631 of 686 namespace reads in the repo were inside a
function or method body and 55 at module-eval time — of those, 8 erased type
positions and ~35 `extends Migration.Current` migration fixtures, leaving fewer
than ten genuine framework sites. The namespace read is for those; a plain
import is for everything else, and "it is in a cycle" is not a reason on its
own (RFC 0205).

For a module-eval read, two shapes are sanctioned, and only these:

- **A namespace object extended with `ActiveSupport::Autoload`** (RFC 0151),
  mirroring Rails' `autoload` lists: each constant is seated by its defining
  module with a plain `Namespace.Name = Klass` assignment, which is type-checked
  against the namespace's declared property, and is read where a module-eval
  read needs it (`include(Base, ActiveRecord.Scoping)`). `constSet` is
  written only where the ported body itself calls `const_set` — 18 sites in the
  vendored Rails tree, tabled in the tasks repo's
  `rfcs/0205-namespace-seats-are-plain-javascript/README.md` — and never as the
  seat spelling. The rule is per body, not per count: a ported gem that calls
  `const_set` qualifies the same way (thor's `rake_compat.rb:64` is the one
  such site outside Rails, and is unported). A class's qualified Ruby path is
  a ruby-compat internal (§ "Constant lookup is an import or a registry"),
  not the seat. `constGet` reads these seats at call time. A constant Rails
  `require`s rather than autoloads is seated with no `autoload` call. Ruby's
  top-level `Object` is `TopLevel` in `ruby-compat/lib/object.ts`: the
  defining gem seats it (`TopLevel.Trails = Trails`) and a reader names it at
  call time (`TopLevel.Trails!.env`), carrying a guard only where Rails has a
  `defined?`. A `globalThis` seat was rejected because a `declare global` in a
  published `.d.ts` reaches every consumer.
- **A zero-import slot module**: a file with no runtime imports at all (so it
  cannot join any cycle) exporting a mutable binding plus a `_setX()` setter,
  which the defining module calls at the bottom of its own body. Readers import
  the binding from the slot and use it at call time. No instance remains:
  every slot has converged onto a namespace seat. Neither shape is what to
  reach for first — a plain ES import is, and the two above are for a
  module-eval read only.

The per-package inventories of namespace objects, seats and the cycles they
break live in [packages/arel/CLAUDE.md](../../packages/arel/CLAUDE.md#call-time-constant-resolution-arel),
[packages/activesupport/CLAUDE.md](../../packages/activesupport/CLAUDE.md#call-time-constant-resolution-activesupport-actionview-actionpack)
and [packages/activerecord/CLAUDE.md](../../packages/activerecord/CLAUDE.md#call-time-constant-resolution-activerecord).

This is a genuine language shortcoming, not a preference, and it is the one
sanctioned shape for it — do not re-derive a per-cluster justification, and do
not reach for a namespace read or a slot when a plain import would do. Before
writing either, check whether the read runs during module evaluation; if it is
inside a function or method body, it is an ES import, cycle or no cycle.
Verify both directions with a plain-node import of the **built** `dist/**.js`
modules as entry modules; a vitest run enters the funnel module first and masks
the TDZ, so a green suite proves nothing here. Deferring the subclass edges
instead (a slot per `extends` site) does not work: nothing then loads the
subclass modules at all, so their self-registration never runs.

### A heavy autoload a boot-time body reads is loaded by an awaited step (`DebugExceptions`)

Rails autoloads some constants whose file requires a heavier framework, and
reads them in a synchronous body at boot: `build_stack` names
`ActionDispatch::DebugExceptions`
(`vendor/rails/v8.1.4.1/railties/lib/rails/application/default_middleware_stack.rb`),
whose file and `DebugView`'s `require "action_view"`
(`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/middleware/debug_exceptions.rb:8`,
`debug_view.rb:7-8`). `ActiveSupport::Autoload` in trails seats such a constant
when its file is evaluated, and cannot evaluate it synchronously.

The constant is an `autoload` on its namespace, under Rails' `autoload_under`
(`vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch.rb:68-88`), with its
file in the namespace's `loadPath`, and it is not a static export of the
package root. The file seats it (`ActionDispatch.DebugExceptions =
DebugExceptions`). The boot step that runs the synchronous body awaits
`rbFRequire(<namespace>.loadPath, "<feature>")` first, as the
`build_middleware_stack` initializer does for `rack/cache`, and the body reads
`ActionDispatch.DebugExceptions`. The awaited `rbFRequire` carries
`@inventedArm rbFRequire — PERMANENT` against this section. A test that builds
the stack itself awaits the same `rbFRequire` at module top level.

### Constant lookup is an import or a registry (`constantize`, `const_get`)

Ruby finds a class by name at run time: `constantize`, `const_get`,
`const_defined?`, `constants`, `path2class`. trails ports that lookup. The
2026-10-28 ruling against it was reversed by the operator on 2026-10-30
(RFC 0213; the heading stays so citations resolve).

- **A name Rails computes, or one application data supplies, is a lookup.**
  `constantize` is `Object.const_get(camel_cased_word)`
  (`vendor/rails/v8.1.4.1/activesupport/lib/active_support/inflector/methods.rb:289-291`):
  `constGet(Object, word)` walks `TopLevel` by segment and calls the
  receiver's `constMissing` on a miss. `compute_type`
  (`vendor/rails/v8.1.4.1/activerecord/lib/active_record/inheritance.rb:260-266`)
  ports line for line. A literal argument is typed through ruby-compat's
  `ConstantTable`, and answers `unknown` otherwise.
- **A known name is still an ES import.** A name that is a literal at the call
  site, and that a plain import can reach, is an import (§ "Call-time constant
  resolution"), or a module-private map or `switch` beside the reader.
- **`registerModel`, `registerController`, `registerJob`, `registerChannel` and
  `registerConnection` are retired** under RFC 0213. A constant is seated on its
  namespace (`constSet(TopLevel, "Name", Klass)`), and the walk finds it there.
- **There are no full-path seats.** A nested constant is seated on its owner
  (`constSet(Owner, "Name", Klass)`), and a class only a generated table names
  is read where the walk reaches it.
- **Class-path tables answer class → Ruby name.** That direction is output:
  `rbModName`, `rbInspect` and exception text, and every Rails body that reads a
  class's `name` to build a string. They are ruby-compat internals. The
  generated `constants*.generated.ts` file each package carries, and in a
  `classPathSeats` package (its `parity.config.ts`) the generated block that ends each class's own
  module, are the only places outside ruby-compat that call
  `defineConstants`. Hand-written code outside ruby-compat never calls
  `defineConstants`, `rbClassPath`, `rbConstTableGet` or reads
  `classpaths`; it reaches a Ruby name only through `rbModName` /
  `rbInspect`.

**A slot or seat read carries no guard**, because the Ruby body it mirrors
carries none: `Arel::Nodes::Node#not` is `Nodes::Not.new self`
(`arel/nodes/node.rb:122`) and raises `NameError` if the constant will not
resolve. So a reader is written `new _Not!(this)`, and an unset slot surfaces as
a plain `TypeError` at the call site — the JS analogue of that `NameError`. A
`throw` explaining that the caller deep-imported the module is invented
surface. The two guarded reads of `ActiveRecord.Base?.` on a standalone
adapter's own path are the one exception, recorded in the activerecord file.
