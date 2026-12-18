# Override arity

## Override arity (Ruby does not check it; TypeScript does)

Ruby lets a subclass replace an inherited method's parameter list outright.
`AbstractAdapter#fetch_type_metadata` takes one argument
(`activerecord/lib/active_record/connection_adapters/abstract/schema_statements.rb:1772`),
MySQL's override adds `extra` (`mysql/schema_statements.rb:223`), and
PostgreSQL's replaces the list entirely with
`(column_name, sql_type, oid, fmod)` (`postgresql/schema_statements.rb:1040`).
No arity check runs, so all three are legal and all three are read as the same
method.

TypeScript checks a derived member against the base member and rejects a
derived signature that requires MORE arguments than the base publishes
(`TS2416 ... Target signature provides too few arguments`). An overload set,
optional parameters, defaults, and breaking the inheritance edge were each
tried and each loses more fidelity than it buys (details in the decision
history). So the base declares the Rails signature plus a rest parameter that
carries the overrides' extra arguments and nothing else:

```ts
fetchTypeMetadata(sqlType: string | null, ..._rest: unknown[]): SqlTypeMetadata
```

The rest parameter is named `_rest` and is never read. It is not extra API
surface (`parity:api:extra` scores members, not parameters) and it is not a
renamed Rails parameter (`parity:api:params` compares the positions Rails
declares), which is why none of the JSDoc receipts fits it: there is nothing
for them to suppress. This section is its receipt.

This is a genuine language shortcoming, not a preference, and it is ratified
repo-wide here. Code carrying an override-arity rest parameter cites **this
section**; a new instance is not a new decision to argue. Two rules bound it:
the rest parameter exists ONLY to admit an override's wider list — never to let
a caller pass arguments Rails has no parameter for — and it is spelled
`..._rest: unknown[]`, so a grep finds every instance.

### Override signature on the static side

A Ruby class method may also replace its parent's parameter types outright.
`HTML5::DocumentFragment.parse(input, encoding_ = nil, positional_options_hash = nil, encoding: encoding_, **options)`
(`vendor/nokogiri/v1.19.7/lib/nokogiri/html5/document_fragment.rb:69-73`)
overrides `XML::DocumentFragment.parse(tags, options_ = ParseOptions::DEFAULT_XML, options: options_, &block)`
(`vendor/nokogiri/v1.19.7/lib/nokogiri/xml/document_fragment.rb:35`). TypeScript
checks the constructor side of `extends` and rejects it (TS2417), and the
`_rest` shape above cannot help: the positions exist in both lists with
unrelated types. An alias of the parent constructor typed without its statics
was tried and drops every inherited static along with the one that conflicts.

So the subclass extends the parent directly, both methods keep their Rails
signatures, and the `extends` line carries
`/** @ts-expect-error TS2417: docs/porting/override-arity.md, "Override signature on the static side". */`
The directive covers that one line only, and reds as unused once TS2417 is
gone. It is spelled exactly
that way, so a grep finds every instance. This section is its receipt.

**The directive is a block comment, never a line comment.** `tsc` drops line
comments from the `.d.ts` it emits and keeps block comments, so a line-comment
directive silences the source while the published declaration still fails
every app that type-checks without `skipLibCheck`. `examples/browser-sqlite`
does, and CI's Examples type check step holds it.

### Override signature on the instance side

The same holds for an instance method whose Rails override returns something
the parent's cannot: `CollectionProxy#delete`/`#destroy` answer the removed
records where `Relation#delete` answers a count, and
`DisableJoinsAssociationRelation#limit` answers an Array
(`activerecord/lib/active_record/disable_joins_association_relation.rb:13-15`).
The member keeps its Rails shape and carries
`/** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */`
(TS2430 on a merged interface). Visibility is not such a conflict: an override
is never narrower than its parent (`execQueries` is public on both).
