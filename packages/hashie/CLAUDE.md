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

## A Symbol key keeps its colon (`stringify_keys`, `to_hash`)

`stringify_keys` and `to_hash(symbolize_keys: true)` turn on whether a key is a
Symbol, so a Symbol key of a `Hashie.Hash` is `":name"` and a String key is
`"name"` (root CLAUDE.md, "`symbolize_keys` on an option hash"). `to_hash`
answers a ruby-compat `Hash`, because its keys need not be strings.

## A plain object is not extended with `StringifyKeys`

`ClassMethods#stringify_keys!` and `#stringify_keys` extend a Hash that does not
answer `stringify_keys!` (`vendor/hashie/v5.2.0/lib/hashie/extensions/stringify_keys.rb:92-118`).
Ruby keeps a Hash's singleton methods apart from its pairs. A plain object has
one namespace for both, so the installed `stringifyKeys` would take the place of
a pair of that name and the pair would be lost. A plain object is therefore
converted without being extended; a ruby-compat `Hash` is extended as in Ruby.
