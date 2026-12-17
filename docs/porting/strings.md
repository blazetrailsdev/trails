# Ruby Strings

## Ruby Strings are JS string primitives (no mutable String carrier)

A Ruby `String` is a mutable object with identity. `str << "x"` and
`str.replace("y")` change the receiver in place, `str.dup` is a second object
with the same content, and `frozen?` is a per-object fact. ActiveModel leans on
all three:

- **Identity across `dup`.** `Attribute#initialize_dup`
  (`activemodel/lib/active_model/attribute.rb:163-167`) dups a duplicable
  `@value`, so `attribute.value` and `attribute.dup.value` are two objects
  (`activemodel/test/cases/attribute_test.rb:134-138`), and a mutation made
  through a deep-duped `AttributeSet` does not reach the original
  (`attribute_set_test.rb:54-69`) while one made through a shallow dup does
  (`:36-51`).
- **An unfrozen copy out of the cast.** `Type::String#cast_value`
  (`activemodel/lib/active_model/type/string.rb:37-44`) answers a `::String`
  with `::String.new(value)` — a new, unfrozen String even for a frozen input
  (`activemodel/test/cases/type/string_test.rb:23-43`) — where
  `ImmutableString#cast_value` (`type/immutable_string.rb:64-70`) answers
  `value.to_s.freeze`.
- **In-place mutation feeding dirty tracking.** `Type::String#changed_in_place?`
  (`type/string.rb:16-24`) exists because the cast value can be mutated after
  it is read: `Attribute#changed_in_place?` (`attribute.rb:70-72`) compares the
  original database value with the live one, so `attribute.value << "!"`
  (`attribute_test.rb:271-277`) and `@model.name.replace("Hadad")`
  (`activemodel/test/cases/attributes_dirty_test.rb:67-73`) mark the attribute
  changed with no assignment, and `Attribute#with_type` (`attribute.rb:91-97`)
  carries the mutation across (`attribute_test.rb:325-330`).

A JS string is a primitive value: no identity, no in-place mutation, and
`Object.isFrozen` is `true` for every one of them. None of the three facts above
has a JS value to hold it. **A Ruby String is a JS string primitive,
everywhere.** trails has no mutable String carrier. A ruby-compat carrier class
was considered and rejected: every `:string` / `:text` attribute read would
change type and break `===`, `typeof`, Map keys and the 197 `typeof x ===
"string"` arms in activemodel and activerecord; it would still have to re-declare
`String.prototype`; and it measured 2–4× on `JSON.stringify` and template
interpolation, to buy eight ActiveModel tests. This is the same trade
packages/activerecord/CLAUDE.md § "Records are not Proxies" records. As a consequence:

- `Type::String#cast_value` returns a primitive. A Ruby `String.new` ports as
  the JS string itself, `""` or the value, with no helper: the value is its
  own copy, and the call gates credit it without a `new` expression.
- `Attribute#initializeDup` keeps Rails' `duplicable?` guard and `dup` call,
  and `rbObjDup` answers a string unchanged. `attribute.value()` and
  `attribute.dup().value()` are the same value.
- `ImmutableString#cast_value`'s `.freeze` is a no-op on a string, and
  `frozen?` is `true` of every cast result, `Type::String`'s included.
- `Type::String#changed_in_place?` stays ported, and is still reached when a
  type's `deserialize` and `serialize` do not round-trip. Its in-place-mutation
  arm is unreachable: no caller can mutate a string a record holds, so a string
  attribute becomes dirty by assignment or `name_will_change!` only.

A Rails test whose assertions turn on String identity, frozenness or in-place
mutation is permanently unportable for that arm. Port the assertions that do
not depend on it; where those leave a running test short of Rails' count, drop
each missing one with a row in `packages/<pkg>/parity/assertion-receipts.ts`
citing this section. A test with nothing left is parked as `it.skip` under a
`PERMANENT-SKIP:` line citing this section, its body kept as the Rails body.

This is a genuine language shortcoming, ratified repo-wide here. There is no
story to add a mutable String carrier, and a new instance is not a new decision
to argue.

### A String has no encoding tag either

`str.encoding`, `force_encoding` and `String#b` read or change a per-object
encoding. A JS string has none, and trails adds none: the carrier that would
hold it is the carrier this section rejects. ruby-compat tags a `Uint8Array`
only. A Rails body that branches on a String's encoding ports the UTF-8 arm,
and a test asserting `str.encoding` is permanently unportable for that
assertion.

**An ASCII-8BIT String is a `Uint8Array`, end to end.** `String#b`,
`IO#read` and `StringIO#read`'s length arm, a binmode or binary-tagged
stream's whole read, `IO.binread`, `Marshal.dump`, `Zlib::Deflate.deflate` and
a binary-directive `Array#pack` answer one, and `bytesize` is its `length`. An encoding-aware `bytesize` over a one-character-per-byte string
was rejected: without a tag, `"\xD0\xCF".b` and the UTF-8 text `"ÐÏ"` are the
same JS string, so any rule telling them apart is a guess, and the guess
answers 4 for `"café".bytesize` where Ruby answers 5. A call site that reads a
`.b` result as a JS string (interpolation, `===`, a regex) converges at that
site, as Ruby keeps binary and text apart there too. A JS regex cannot match
bytes, so where Ruby scans a binary String with one (`Multipart::Parser`,
`Migration.copy`'s `sub!`), the bytes are read one character per byte for the
scan and written back as bytes.
