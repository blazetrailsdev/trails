# Ruby modules and `initialize`

## Module mixins (Ruby `include` → TypeScript)

Rails uses `include`/`extend` to mix module methods into a class. TS has no
language-level equivalent, so `@blazetrails/ruby-compat` and
`@blazetrails/activesupport` supply one for each Ruby construct. **Pick by
what the Ruby does**, so the TS reads back as the same mixin:

| Ruby                                | TypeScript                           |
| ----------------------------------- | ------------------------------------ |
| `include SomeModule`                | `include()` / `Included<>`           |
| `extend SomeModule`, `ClassMethods` | `extend()` / `Extended<>`            |
| `prepend SomeModule`                | `prepend()`                          |
| `included do ... end`               | the `included` / `extended` hooks    |
| `class_attribute :foo`              | `classAttribute()`                   |
| one method, no module               | a `this`-typed function on the class |

**One method, no module.** Where Rails defines a single method rather than
mixing a module, assign a `this`-typed function directly:

```ts
// attribute-methods.ts
export function aliasAttribute(this: AttributeMethodHost, newName: string, oldName: string): void {
  this._attributeAliases[newName] = oldName;
}

// model.ts
import { aliasAttribute } from "./attribute-methods.js";
export class Model {
  static aliasAttribute = aliasAttribute;
}
```

Why: code lives in the file that matches Rails' layout (so `parity:api`
finds it), no delegation wrappers, type-checked via the host interface,
and `this` resolves to the actual subclass at runtime. This form is for an
_individual_ method. A run of `static X = X` lines standing in for one Ruby
`extend SomeModule` is a hand-rolled `extend`: use `extend()`, so the mixin
survives as one construct.

**Instance methods mixed in bulk** (Rails' `include QueryMethods`) are
`include()` / `Included<>`; see `ruby-compat/lib/include.ts` and `relation.ts` +
`relation/query-methods.ts`. **Class methods mixed in bulk** (Rails'
`extend SomeModule`, and the `ClassMethods` half of an
`ActiveSupport::Concern`) are `extend()` / `Extended<>`.

**An `included do ... end` block** is a property on the module keyed by the
exported `included` symbol (`Symbol.for("@blazetrails/ruby-compat:included")`).
`include()` calls it with the including class after the module's methods are
installed, which is where Ruby runs the block; `extend()` does the same with
`extended`. `ruby-compat/test/include.test.ts` covers both: "fires the included
callback after methods are copied" and "does not copy the included symbol onto
the prototype".

**`class_attribute :foo`**, including one inside an `included do` block, is
`classAttribute()`, which already gives Rails' semantics (reads walk the
constructor chain, writes are local to the class); do not hand-roll
copy-on-first-write per call site.

When NOT to use these:

- A **string-named** `extended` / `included` / `inherited` method. Those names
  are Ruby lifecycle hooks; a TS method spelled that way is drift, not a
  mirror, which is why `SKIP_GROUPS` in `parity/conventions.ts` marks
  them `tsMirrorIsDrift: true` and `parity:api:extra` keeps flagging them. The
  hooks above are symbol-keyed, so they never collide with that entry. A package
  that `parity.config.ts` does not exempt from `hookDefinition` has each Rails
  definition of one scored as that symbol-keyed member.
- `inherited`, unlike the other two, does not fire by itself: JS has no hook that
  runs when a subclass is defined (see docs/porting/class-model.md § "`inherited` is deferred to
  own-property memo guards"). A class that registers itself
  (`DescendantsTracker.registerSubclass`) runs its parent's `[inherited]` then.
- If the method needs Model-specific state beyond the host interface,
  keep it in `model.ts` directly.

### A Ruby module is a JS object or a JS class

**A Ruby module is a JavaScript object or a JavaScript class. There is no
third shape.** ruby-compat's `Module` class, a carrier spliced into an
includer's prototype chain, was deleted (RFC 0266); `rbCModule` is only Ruby's
`Module` constant, the class of a plain-object or class module. A carrier is
never the answer to a porting problem.

- **Plain-object module.** Its own enumerable members are its instance
  methods, which `include()` copies onto the includer's prototype. Its own
  non-enumerable members are its singleton methods (what `extend()` installs,
  such as `Concern`'s hooks) and its module state (`Concern`'s
  `@_dependencies`). A member whose name starts with a capital is a constant
  and is not copied. Reach for this shape first.
- **Class module.** A TS class marked with `static readonly [classModule] = true`.
  Its prototype holds the instance methods, enumerable or not, and its
  statics hold the singleton methods. Use it when a module has a singleton
  and an instance member of the same name (`mattr_accessor`), or when a
  definer writes instance members non-enumerably (`attr_internal`,
  `delegate`, accessor `defineProperties`): `FormHelper`, `SanitizeHelper`.
  A Ruby module with both `def x` and `def self.x` is a class module too:
  `extend()` copies only its prototype, so a module function never reaches
  a host (`ActiveModel::Naming`: `model_name` on the prototype, `plural` &c.
  as statics).

**A module that includes a module records it.** `include(mod, other)` on
either shape copies nothing onto `mod`. When a class later includes `mod`,
`rbModAppendFeatures` appends the recorded modules first, as
`include_modules_at` (`vendor/ruby/v3.3.11/class.c:1253`) walks the included
module's ancestry, so `mod`'s own methods outrank them and the class reports
`other` as included. A `Concern` dependency still goes through
`Concern#append_features`.

**A method defined on a module after it is included** has no carrier-free
form: Ruby's includers share the module's method table (`rb_include_module`,
`vendor/ruby/v3.3.11/class.c:1179`), and the operator has ruled out both a
carrier and a list of a module's includers. Each such site is ported so that
its definitions exist before the include. That is the remedy, except for a
reopenable module below — "leave it on a `Module` until its own story
settles it" is not another one, and reaching
for the carrier because the ordering is awkward is how the 61 remaining
instances got there.

**A reopenable module** is the one exception (RFC 0275, ruled by the
operator on 2026-12-04). A module that code is ported to define into after it
has been included, where no load order can put the definition first, is
marked reopenable: `[reopenable]: true` from `@blazetrails/ruby-compat/include`,
non-enumerable on a plain-object module and `static readonly` on a class
module, with a `@noRailsEquivalent PERMANENT` receipt citing this section.
`include()` and `prepend()` record its includers privately to ruby-compat,
skipping a class whose ancestry already holds it; its later members are
defined with `rbModDefineMethod`, which writes them through to every live
includer that has no own method of that name; and a later `include` into it
reaches those includers, as `rb_include_module` walks a module's subclasses
(`vendor/ruby/v3.3.11/class.c:1189-1215`). That holds for a reopenable
`Concern` too: Ruby's `append_features` only records the dependency, because the
railtie reopens `ActionController::ApiRendering` before `API` autoloads and
includes it, and ES imports load `API` first, so `Concern.appendFeatures` also
appends to the live includers. The gems' helper reopens
(`TextHelper`, `FormHelper`) and `RoutingUrlFor` are marked so. No site keeps
a hand-written includer list, except the route set: `NamedRouteCollection`'s
helper modules and `MountedHelpers` keep theirs, because `clear!` removes
helpers from includers and restores a lower module's copy, and the url-only
and path-and-url includers are told apart (`_appendIncluder`,
`isIncludedMember`); neither is `define_method`.

Two further rulings settle two more shapes (RFC 0266, operator, 2026-12-03):

- **One owner: write-through.** A module with one owner, one that a class
  creates and includes and no other class includes (generated attribute
  methods, whether built in one expression as at
  `activemodel/lib/active_model/attribute_methods.rb:401` or in two as at
  `activerecord/lib/active_record/attribute_methods.rb:43-47`; `EnumMethods`,
  `enum.rb:329-330`; `LazilyDefineAttributes`' column-backed accessors), may define a later member
  straight onto that class's prototype, skipping a name the class already
  answers (docs/porting/attribute-readers.md § "Generated attribute readers are properties"), with its `super`
  seated by `rbSeatSuper`. The module has one owner, so this is write-through,
  not an includer list.
- **Many includers: no list.** Every site where the set can be fixed before
  the include does so. `Renderers.add`, `LookupContext.register_detail` and
  `Marshalling::Methods`' `format_version=` fix their set before the include
  (`Collector` is marked reopenable instead, since Rails' own tests register a
  Mime type after it); a call after it does not reach an existing includer, and that
  is a permanent limit (`format_version=` needs no later definition where the
  port reads the version at call time). `GeneratedRelationMethods` does not
  generate: a delegated class method answers through the Relation Proxy's
  miss path.
- **A seated `super` does not see a later include** (RFC 0266 question 3,
  option C, operator, 2026-12-05). `Integration::Runner#method_missing` /
  `respond_to_missing?` and `RoutingAssertions#method_missing` reach
  `ActiveRecord::TestFixtures` through `rbCallSuper`, so `TestFixtures` is
  included into `ActiveSupport::TestCase` (`test_help`) before
  `IntegrationTest` loads; a `TestFixtures` include after the integration
  modules are seated is not seen by their `super`, a permanent limit.

The `pnpm parity:modules` gate, which counted `Module` carrier uses per
package against a `module-count-mark.json`, is retired: the class it counted
was deleted (trails#11215), and its gate, marks and CI step went with it.

## A module's `initialize` is inlined into the constructor (`@inlinedFrom`)

Ruby lets a module define `initialize` and reach the next one up the ancestor
chain through `super`. A JS constructor has no such chain through a mixin.
**trails has no `initialize` methods**: Ruby's `new` / `initialize` chain is
written as JS constructors, by two rules.

- **A Rails class that inherits from a class uses JS `super()`.** Statements
  that only compute arguments stay ahead of it. Where Ruby does work on `self`
  and then calls `super`, and the parent's body does not read that work,
  `super()` is hoisted to the first line. JS forbids `this` before `super()`,
  so that reorder is forced by the language and is the sanctioned spelling.
- **A module's `initialize`, or a parent's that reads the child's setup, is
  inlined.** The body is written into the constructor at the position Ruby's
  `super` occupies, line for line, in the constructor of each class that
  includes or prepends the module. A `new` that arrives through a
  `ClassMethods` module the class extends is inlined at the head of the
  constructor the same way. A class's own `def self.new` is not an inlining:
  `Klass.new` and `new Klass` are one operation, so it is the first part of
  the constructor and takes no tag (see activerecord § "A record is built with `new Klass`
  only").

A parent constructor never calls an overridable hook to let a subclass run
early. JS runs a subclass's field initializers after `super()` returns, so a
field such as `history = []` overwrites whatever the hook set.

The worked example is `Base`. `ActiveModel::API#initialize`
(`activemodel/lib/active_model/api.rb:80-84`) is
`assign_attributes(attributes) if attributes`, then `super()`.
`ActiveRecord::Core#initialize`
(`activerecord/lib/active_record/core.rb:472-480`) sets `@new_record` and
`@attributes`, calls `init_internals` and `initialize_internals_callback`, and
only then calls `super`, which lands in `API#initialize` because
`ActiveRecord::Base` includes `ActiveModel::API` directly
(`activerecord/lib/active_record/base.rb:283`). So `Base`'s constructor is
`Core#initialize`'s body with `API#initialize`'s line at the `super` position:

```ts
/**
 * @inlinedFrom ActiveRecord::Inheritance::ClassMethods#new rails/v8.1.4.1/activerecord/lib/active_record/inheritance.rb:56-78
 * @inlinedFrom ActiveRecord::Core#initialize rails/v8.1.4.1/activerecord/lib/active_record/core.rb:472-483
 * @inlinedFrom ActiveModel::API#initialize rails/v8.1.4.1/activemodel/lib/active_model/api.rb:80-84
 */
constructor(attributes = null) { … }
```

The call gates hold a tagged constructor to the calls of each cited body and to
the ivars it assigns: a dropped `@step = 0` is reported as `@step → _step`. Where
only a module includes the cited one (`def self.included(base)` runs
`base.include Steps`), the constructor in that module's file ports its includer
and is compared as such. Neither it nor its class counts as extra surface, so they
take no `@noRailsEquivalent`.

`@inlinedFrom` names the Ruby body a segment of a constructor came from:

- **Where.** On a class constructor's JSDoc, on a `static async new` that
  holds the async segments of `initialize` (docs/porting/promises.md § "Every promise has an owner"),
  or on the JSDoc of a class method that inlines a module method's `super`
  (below), and nowhere else, one tag per inlined segment, in chain order. An
  inlined segment whose work is async in JS goes in `static async new`, never
  in the constructor.
- **Value.** Exactly one shape: a Ruby `Module#initialize` or
  `Mod::ClassMethods#new` on a constructor, or the `Module#<method>` the method
  is named after, whose Rails body calls `super`, then its citation
  `<source>/<version>/<file>:<first>-<last>`, the span of the `def`, relative
  to `vendor/` and not spelling it. No prose, no story id, no `PERMANENT`.
- **The tag follows the file.** Only a body whose `def` lives in a different
  Ruby file from the one the constructor's file mirrors is tagged. A module
  defined in the same `.rb` as the class that includes it is inlined the same
  way and carries no tag, and a tag on one is an error.
- **The citation is derived, never hand-edited.** It comes from
  `rails-api.json`: `pnpm parity:api:inlined:fix` rewrites the path and line
  span, and `pnpm vendor:recite` rewrites a stale version. It is there for the
  reader. It does not detect a changed Rails body; the body pins
  (`pnpm parity:api:pins`) do.
- **It is not a licence for arel's `inlined-from` bucket.** That bucket is the
  general case, a module member whose body sits on an including class's file,
  and it is pinned at 0. The tag admits a constructor segment from the closed
  list of hooks in `packages/parity/eslint/inlined-from-placement.mjs` and nothing
  else.

**A module installed at run time is inlined behind a guard.** Where the
include or prepend happens in a load hook, conditionally, or on a subclass the
port cannot see (`EncryptedFixtures` prepended onto `Fixture` only under
`encrypt_fixtures`, `railtie.rb:382-387`; `Thor::Actions` included by a user's
Thor class), the body is still inlined at Ruby's `super` position in the
nearest constructor, wrapped in `if (isModuleIncluded(new.target, Mod))`, the
`include?` question Ruby's ancestor chain answers. The guard carries
`@inventedArm if — PERMANENT` where the arm gate compares the declaration, and
the segment is tagged where the Rails manifest records the include
(`inlined-from-manifest-follows-included-hook-includes`).
A segment behind such a guard is also tagged where no framework class includes
the module, as with an open-set module only application code includes
(`ActiveModel::Attributes#initialize` in `Model`'s constructor): the guard
names the module, and the gate pairs the tag with that module's `initialize`
directly.

`parity:api` credits a tagged module hook to the constructor, both call gates
compare the constructor against the tagged bodies in chain order, and
`pnpm parity:api:inlined` reds on a stale or unfounded tag (see "Before you
open the PR"). `initialize_copy` / `initialize_dup` / `initialize_clone` are
the `rbObjDup` / `rbObjClone` protocol and stay methods. This rule was set by
the operator on 2026-10-08 (RFC 0188).

**A module method's `super` is inlined the same way** (RFC 0197). A copied
plain-module method has no link to resume a `super` search from, so a module
method `M#foo` whose Rails body calls `super` is not kept as a member of `M`.
For each class `C` that includes `M`, `C#foo` is `M#foo`'s body with the next
`foo` in `C`'s Rails ancestry inlined at the `super` position, line for line,
until a body makes no `super` call or the chain reaches `C`'s JS superclass,
where the `super` stays a real `super.foo()`. `C#foo` carries one
`@inlinedFrom <Module>#foo <citation>` per segment from another Ruby file, in
ancestor order, with the citation shape above. A module that is a `super`
target converts in the same PR as the module whose `super` reaches it, because
a plain module's copied methods outrank every carrier link.

**A module included by an open set of classes binds `super` at include time**
(RFC 0197). Inlining needs the list of
includers, and a concern application code includes (`ActiveModel::Dirty`,
`Validations`, `Attributes`, `TestFixtures`, a prepended `Correctable`) has
none. For such a module the method stays in the module's own file under its
Rails name, and its `super` is `rbCallSuper(this, foo, ...args)` (MRI
`rb_call_super`, `vendor/ruby/v3.3.11/vm_eval.c:366`). When `include()`,
`prepend()` or `extend()` copies `foo` over a method the target already
answers, it seats that method under a slot private to `foo`; `rbCallSuper`
reads it with one property read and, with nothing seated, falls through to
`Kernel`, then to the receiver's own `methodMissing`. The seat is a snapshot: a method defined above the target after the
include is not seen, so a `super` that reaches a live-include module stays on a
`Module`. A method a class defines itself is not overwritten by the copy, so
its JS `super.foo()` skips the module. Where the module's includers are a
closed set of framework classes, that class inlines the module body at its
`super` (`HasManyThroughAssociation#buildRecord`). Where they are an open set,
or the module is built per include (`has_secure_password`'s
`InstanceMethodsOnActivation.new`), the copy seats the module's method beneath
the class's own, and the class's `super` is `rbCallSuper(this, own, ...args)`,
`own` being the class's own method or accessor half: a model's
`def password=(v); ...; super; end`
(`vendor/rails/v8.1.4.1/activemodel/test/models/user.rb:19-23`). The most
recent include is the one reached, and each seated method's own `super`
reaches the one included before it. A class that inlines instead lists the
name under `static readonly [shadowsIncluded]`, which leaves it unseated
(`Base#initInternals`). Inlining stays the rule for a module whose includers are a
closed set of framework classes.
