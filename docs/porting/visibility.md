# Method visibility

## Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)

Ruby's `basic_obj_respond_to` (`vendor/ruby/v3.3.11/vm_method.c:2864-2879`) takes a
`pub` flag and hands it to `method_boundp` (`:1788-1818`), so `respond_to?(:m)`
and `respond_to?(:m, true)` can answer differently for the same receiver, and
`Kernel#public_send` (`vm_eval.c:1350`) raises `NoMethodError` "private method
'…' called for …" where `send` dispatches. Visibility is a property of the
method entry, readable at run time.

JS has no such fact of its own: a `#private` member is not a string-named
property at all (invisible at both `pub` values), and a TS `private` /
`protected` member is a compile-time annotation with no runtime residue
(visible at both). **trails has no runtime privates.** A Rails-private method
is marked `private` / `protected` in TypeScript, and `@internal` per
`blazetrails/rails-private-jsdoc`, and that is the whole port. No side table,
no `#private` emulation, no Proxy. A ruby-compat side table was built and
removed: it cost ~70% on every `public_send` (one per mass-assigned
attribute), almost nothing used it, and it could not make `topic.title` raise
where `send(:title)` succeeds.

As a consequence:

- Ruby `private` / `protected` ports as the TS keyword plus `@internal`. Nothing
  is recorded at run time, and `Module#private` / `Module#protected` /
  `private_constant` are not ported.
- `respond_to?(m)` and `respond_to?(m, true)` answer the same for a defined
  method, so `rbObjRespondTo(obj, mid)` and `basicObjRespondTo(obj, mid)` take
  no visibility argument. A Rails override keeps its include-private parameter
  (`isRespondTo(name, includePrivate = false)`) and does not read it, and an
  arm whose only difference is that flag is removed:
  `ActiveModel::AttributeMethods#respond_to?`'s second `super(method, true)`
  (`attribute_methods.rb:536-541`) cannot answer differently from its first.
- A Rails `public_send` that survives docs/porting/dispatch.md § "A dispatch by name is spelled
  directly" ports as `rbFSend`, which raises `NoMethodError` for an undefined
  name and goes to `methodMissing`. `public_method_defined?` is
  `rbModMethodDefined`, `public_instance_method` is `rbModInstanceMethod`, and
  `public_methods` is `rbObjMethods`; `private_methods` and
  `protected_methods` are always empty and are not ported.
- A Rails test whose assertions turn on private / protected visibility at run
  time is permanently unportable for that arm: `assert_not_respond_to` on a
  private method, `assert_raise(NoMethodError)` on a private call, a `public_send`
  refused by a private writer ("attribute readers/writers/predicates respect
  access control" and "bulk updates respect access control",
  `activerecord/test/cases/attribute_methods_test.rb:1013-1048`). Port the
  assertions that do not depend on it; park the rest as `it.skip` under a
  `PERMANENT-SKIP:` line citing this section.
- Code whose Rails body branches on visibility (Thor's `public_method?` /
  `private_method?` deciding what is a command) needs an explicit mechanism
  decided per class, not a general visibility table. Without one the branch reads
  "defined".
- A route constraint named after a private `Request` method is kept.
  `Mapping#build_conditions` (`action_dispatch/routing/mapper.rb:198-204`) drops
  it, because `public_method_defined?` is false for the method; in trails the
  method is public. Permanent by the operator's ruling (2026-12-28), and pinned
  by "keeps a constraint naming a Rails-private Request method" in
  `mapper.trails.test.ts`.
- `ActiveRecord::Core#to_ary` (`activerecord/lib/active_record/core.rb:825-835`)
  is not ported. It is private and answers `nil`, there only to keep
  `Array#flatten` off a record's `method_missing`, so a Rails record does not
  `respond_to?(:to_ary)`. A `toAry` member would answer "defined", and
  `serializable_hash` (`activemodel/lib/active_model/serialization.rb:141`) and
  `fields_for_with_nested_attributes`
  (`actionview/lib/action_view/helpers/form_helper.rb:2712-2717`) would read a
  single record as a collection. Its scoped skip for `core.rb` / `base.rb` is
  permanent.
- `defineModule`'s section record (`ruby-compat/lib/include.ts`), read by
  `publicInstanceMethods`, is such a mechanism and stays. It is read once at
  load, where a Rails body enumerates `public_instance_methods`
  (`relation/delegation.rb:18`, `associations/collection_proxy.rb:1156-1157`),
  and never at dispatch.

This is a genuine language shortcoming, ratified repo-wide here. There is no
story to add a runtime visibility carrier, and a new instance is not a new
decision to argue.
