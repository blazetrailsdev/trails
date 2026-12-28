# hashie — Claude guide

Rules that bind only inside `packages/hashie`. The repo-wide rules, the fidelity
standard and the pre-PR checklist are in the root [CLAUDE.md](../../CLAUDE.md).
The scope below is RFC `0376-omniauth-gem-port` § 2.

## Only the `Mash` closure is ported

OmniAuth uses hashie only as `Hashie::Mash`, and `require "hashie/mash"` loads
nine files of `vendor/hashie/v5.2.0/lib/hashie/`: `mash.rb`, `hash.rb`,
`array.rb`, `utils.rb`, `logger.rb`, `extensions/key_conflict_warning.rb`,
`extensions/stringify_keys.rb`, `extensions/pretty_inspect.rb` and
`extensions/array/pretty_inspect.rb`. Those and `version.rb` are the port. Every
other file (`Dash`, `Trash`, `Clash`, `Rash`, the coercion, `deep_*` and
access extensions, `Persistable`, the YAML parsers, the railtie and the
optional `Mash` extensions) is unported. Their unported-files rows, and their
specs' rows, are permanent, as Trilogy's are. Ruled by the operator on
2026-12-16.

`lib/hashie.rb` also includes `SymbolizeKeys::ClassMethods` into `Hashie`'s
singleton. That module is one of the unported files, so `hashie.ts` extends
`StringifyKeys.ClassMethods` only.

## `Mash.load` and `Mash#with_accessors!` are not ported

Both reach past the closure: `load` (`vendor/hashie/v5.2.0/lib/hashie/mash.rb:92-101`) defaults to
`Extensions::Parsers::YamlErbParser`, which evaluates ERB, and Node has no Ruby
evaluator; `with_accessors!` (`mash.rb:121`) extends
`Extensions::Mash::DefineAccessors`. OmniAuth calls neither. Both are scoped
skips for `mash.rb` in `parity.config.ts`, and `load`'s examples in
`mash_spec.rb` are parked as `it.skip` under a `PERMANENT-SKIP:` line citing this
section. Ruled by the operator on 2026-12-16.

## `Kernel#object_id` is not a `Mash` method

`Mash#log_collision?` (`vendor/hashie/v5.2.0/lib/hashie/mash.rb`) warns when a
key names a method the Mash answers. Ruby's `Kernel#object_id` is one, so
`mash_spec.rb:141` expects a warning for an `object_id` key. The ruby-compat
`Hash` does not answer `objectId`, so that example is parked under a
`PERMANENT-SKIP:` line citing this section. `Enumerable#zip` and
`Enumerable#cycle` are ported as `Hash#zip` and `Hash#cycle`, so a `zip` or
`cycle` key warns as in Ruby and `mash_spec.rb:198` runs. Ruled by the operator on 2026-12-20.

## A Symbol key is a JS symbol (`stringify_keys`, `to_hash`)

`stringify_keys` and `to_hash(symbolize_keys: true)` turn on whether a key is a
Symbol, and the keys come from tokens and parsed responses, so a key is data
(root [CLAUDE.md](../../CLAUDE.md), "A Ruby Symbol is a JS string, never a JS
`Symbol`"). A Symbol key of a `Hashie.Hash` is `Symbol.for("name")`. Every
string key is a String key and keeps its text, so `stringify_keys` leaves
`":name"` alone. `to_hash` answers a ruby-compat `Hash`, because its keys need
not be strings, and `to_hash(symbolize_keys: true)` answers JS symbol keys.

An option hash is not data: `toHash({ symbolizeKeys: true })` keeps the bare
camelCase keys of RFC 0149.

Ruled by the operator on 2026-12-27 (RFC 0466). This replaces this section's
rule of 2026-12-17 (trails#11522), "A Symbol key keeps its colon", under which a
Symbol key was `":name"`.

Until story `gem-ports-tell-a-symbol-from-colon-text` lands, `lib/` still follows
the old rule. Do not add an `isSymbol` test to this package.

## A plain object is not extended with `StringifyKeys`

`ClassMethods#stringify_keys!` and `#stringify_keys` extend a Hash that does not
answer `stringify_keys!` (`vendor/hashie/v5.2.0/lib/hashie/extensions/stringify_keys.rb:92-118`).
Ruby keeps a Hash's singleton methods apart from its pairs. A plain object has
one namespace for both, so the installed `stringifyKeys` would take the place of
a pair of that name and the pair would be lost. A plain object is therefore
converted without being extended; a ruby-compat `Hash` is extended as in Ruby.

## `method_missing` definers in this package

`Hashie::Mash` (`vendor/hashie/v5.2.0/lib/hashie/mash.rb:473-517`) is a Proxy
spliced above `Mash.prototype`, as Thor's `HashWithIndifferentAccess` is.

- **A read** that misses the class asks `isKey` first, so a stored `isAdmin`,
  `nameBang` or `name_` reads as itself. After that `isName` is `name?`,
  `nameBang` is `name!` and `name_` is `name_`. `PROTOCOL_PROBES` and
  `KERNEL_METHODS` read `undefined` unless the key is stored.
  `methodMissing` and `respondToMissing` take the Ruby spelling (`"name?"`).
- **A read with arguments or a block** is an explicit call:
  `mash.methodMissing("abc", "x")`, `mash.customReader("name", fn)`.
- **An assignment** is Ruby's `name=`, so it stores the key and warns, also for
  a name `Mash` or a subclass defines (`mash.merge = 1`). JS finds such a
  method on the class prototype and would write an own property over it, so the
  constructor seats a second Proxy, with the `set` trap, between the instance
  and its class's prototype. A name with a JS setter is Ruby's defined `name=`
  and runs the setter.
- **A key that a member hides** is read with `mash.get("size")`. The conflict
  warning names it. `disableWarnings` and `quiet` take the bare member name
  (`"size"`).
- **`KeyConflictWarning#inherited`** is an own-property memo guard: a subclass
  copies its parent's disabled warnings on the first read of its own.
