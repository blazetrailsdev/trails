# Classes, singletons and `inherited`

## A class and a method of one name are a callable class (`ChunkyPNG.Dimension`)

Ruby keeps constants and methods in separate tables, so a module can hold a
class and a module method of the same name: `ChunkyPNG::Dimension` and
`ChunkyPNG.Dimension(*args)`
(`vendor/chunky_png/v1.4.0/lib/chunky_png/dimension.rb:31-38`, `:68`), as
`Kernel#Integer` sits beside `Integer`. JS has one binding per name, and a
class cannot be called without `new`. So the class is declared unexported and
exported under its own name through a `Proxy` whose `apply` trap is the module
method's body:

```ts
class Dimension { … }
const DimensionFactory = new Proxy(Dimension, { apply(_target, _thisArg, args) { … } });
Dimension.prototype.constructor = DimensionFactory;
export { DimensionFactory as Dimension };
```

`new Dimension(2, 3)` and `ChunkyPNG.Dimension("2x3")` are then both spelled
as Ruby spells them, `instanceof` and `obj.constructor` answer the exported
value, and the class's Ruby path is unchanged. `parity:api` and
`parity:class-paths` read the shape through `isExportedAsCallableClass`
(`packages/parity/lib/api-compare/callable-class.ts`). Both names have Ruby
counterparts, so the shape takes no `@noRailsEquivalent` tag; this section is
its receipt. It is for a Ruby class and method that share one name, and
nothing else.

## `inherited` is deferred to own-property memo guards (`ModelSchema.inherited`)

docs/porting/modules.md § "Module mixins" says only `inherited` has no JS equivalent. JS has no hook
that fires when `class Child extends Parent` is evaluated, so wherever Rails'
`inherited` resets or seeds per-class state, trails defers it to the first read
or first write on the subclass: a memo is answered only when it is an own
property of the class being asked (`Object.hasOwn(host,
key)`), so an inherited memo reads as unset — the observable state `inherited`'s
reset leaves behind — with nothing running at definition time. A lazy reset at
first read would clobber memos written to the child before it, and a decorator
or registration step on every model is invented Rails-facing surface. This is
a genuine language shortcoming, ratified repo-wide; an own-property memo guard
is the port of `inherited`, not a deviation to retire, and there is no story to
port `inherited` as a hook.

`ActiveRecord::Base`'s chain, all eight modules that define `inherited` under
it, is in
[packages/activerecord/CLAUDE.md](../../packages/activerecord/CLAUDE.md#inherited-is-deferred-to-own-property-memo-guards-modelschemainherited);
the `Class#subclasses` seat is in
[packages/activesupport/CLAUDE.md](../../packages/activesupport/CLAUDE.md#classsubclasses-is-seated-on-a-classs-first-own-write-callbacksclassmethodsset_callbacks);
`ParamsWrapper` is in
[packages/actionpack/CLAUDE.md](../../packages/actionpack/CLAUDE.md#paramswrapperclassmethodsinherited-runs-at-a-subclasss-first-_wrapper_options-read);
Thor's is in [packages/trailties/CLAUDE.md](../../packages/trailties/CLAUDE.md#thor-commands-register-through-an-explicit-methodadded).

## `singleton_class` is a per-object subclass (`rbObjSingletonClass`)

Ruby's `obj.singleton_class` (`vendor/ruby/v3.3.11/object.c:288`, `class.c:2215`) is a
class of the object's own. It sits between the object and its class, and
`obj.class` skips it (`rb_obj_class`, `object.c:296`). So
`t2.singleton_class.validates(:title, uniqueness: true)`
(`activerecord/test/cases/validations/uniqueness_validation_test.rb:109`) gives
only `t2` the validator, and `t2.class` is still `Topic`.

JS has no per-object class. `rbObjSingletonClass(obj)`
(`ruby-compat/lib/object.ts`) is the settled shape. It creates a subclass of
`obj.constructor` on first call and makes it `obj`'s prototype. Its
`prototype.constructor` is set back to the real class, so `obj.constructor`
keeps answering Ruby's `obj.class`. `rbModSingletonP` is
`Module#singleton_class?`. Rails code that branches on `singleton_class?` ports
the branch as it is: `ClassAttribute.redefine`'s instance-reader arm
(`class_attribute.rb:7-13`), and `UniquenessValidator#initialize`'s
`@klass.superclass` (`uniqueness.rb:16`).

Because a Ruby singleton class never fires `inherited`, the own-property memo
guards (§ "`inherited` is deferred to own-property memo guards") treat it as an unreset subclass. Do not
read class-level schema memos off a singleton class. Rails does not either:
every Rails call that reaches them goes through `record.class`.

A JS class has no metaclass apart from its own statics, so
`rbObjSingletonClass` raises `TypeError` for a class receiver. Code whose Rails
body reaches a class's singleton class keeps working on the class itself, and
`ClassAttribute.redefine`'s `attached_object.is_a?(Module)` arm is unported
for a JS-class receiver only. A plain-object module is an ordinary object with
a real singleton class, so for it the arm is taken
(`rbClassAttachedObject`).

## A revived object copies a constructed instance (`init_with` / `marshal_load`'s `initialize`)

Ruby's `TimeZone#init_with` is `initialize(coder["name"])`
(`activesupport/lib/active_support/values/time_zone.rb:582-584`), and
`TimeWithZone#init_with` / `#marshal_load` call `initialize` on the receiver
Psych or Marshal allocated (`time_with_zone.rb:190-192`, `:535-537`). trails
has no `initialize` methods (docs/porting/modules.md § "A module's `initialize` is inlined into the
constructor"), and a JS constructor cannot run on an object that already
exists. **Such a body is written `Object.assign(this, new Klass(...))`**, or
through the class's Rails constructor (`TimeZone.create`): the instance Ruby's
`initialize` would have built, copied onto the receiver. A coder-aware
allocator in Psych's `revive` was rejected, since Ruby's allocator never sees
the coder. Each compared site carries `@inventedArm assign — PERMANENT`;
`marshalLoad` has no skeleton row, so it carries none.
