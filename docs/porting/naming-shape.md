# A `?` or `_` in a name

## A `?` or `_` in a name (RFC 0208)

One rule decides when a TS name may carry a `?`, a leading or trailing `_`, a
snake_case segment or a JS protocol name. Its gate,
`pnpm parity:api:naming-shape`, labels every declaration with the shape
below and holds each changed file's debt count, in the packages its `ENROLLED`
list names, against the same file at the merge-base, as `parity:api:sends`
does. Elsewhere the rule is enforced by review.

1. **`foo?`** is `isFoo`, `hasFoo` (`HAS_PREDICATE_ALIASES` /
   `PLURAL_PREDICATE_ALIASES` in `packages/app-parity/lib/conventions.ts`), or bare
   `foo` for a value-returning predicate. A quoted `"foo?"` member is allowed
   only where Ruby also defines the bare `foo` (`Logger#info` / `info?`), or
   where it is a Ruby-visible dispatch key on a ratified Proxy row
   (`StringInquirer`, `ArrayInquirer`, Mime). A `Q` suffix is never allowed.
   **Generated attribute predicates are `has*`**: `attribute_method_suffix
"?"` generates `hasTitle` for `title?`, its pattern target is
   `queryAttribute` (`attribute?` is a private alias of `query_attribute`,
   `activerecord/lib/active_record/attribute_methods/query.rb:25-26`), and
   each is a getter by docs/porting/attribute-readers.md § "Generated attribute readers are properties".
2. **A leading `_`** is allowed only for (a) a Rails leading underscore;
   (b) a Ruby `@ivar` mirror (`@new_record` → `_newRecord`), which is TS
   `private` / `protected` / `#` or carries `@internal` — `@internal` first,
   then `protected`; (c) the helper spelling of a Ruby method private on every
   host, with `@internal`
   ([docs/ruby-ts-conventions.md:69-77](../../docs/ruby-ts-conventions.md));
   (d) the unused-parameter marker; (e) a name with no Rails counterpart that
   carries `@internal` plus a `@noRailsEquivalent PERMANENT|CONVERGEABLE`
   receipt. Any other leading `_` is labelled `invented` and is debt. Which
   `@ivar`s a class sets is read from `rails-api.json`'s per-class `ivars`.
3. **A trailing `_`** is for a reserved-word local only
   ([docs/ruby-ts-conventions.md:120-128](../../docs/ruby-ts-conventions.md)), and
   `_rest` for override arity only (docs/porting/override-arity.md § "Override arity").
4. **snake_case in a declaration name** is debt. Object keys are data and are
   not measured, and so is a name that is its column's: a `declare`d column
   reader, or a generated attribute method (`content_typePreviouslyChanged`),
   on an `ActiveRecord::Base` descendant, and a `declare`d non-callable field
   on a class module, which types its host record's column, or a class module's
   getter that overrides that column's reader and reads it with
   `get("<its own name>")` (devise-two-factor's `otp_secret`). `parity:api`
   credits that getter to the Ruby method of the same name. A static constant
   keeps its Ruby spelling (racc's `Racc_arg`) and is not measured either.
5. **JS protocol members** (static `call`, `valueOf`, `toJSON`, `Symbol.*`
   keys) carry a `@noRailsEquivalent PERMANENT` receipt citing the section
   that ratifies them. **`then` is ratified as a class**: a thenable needs no
   receipt and is not counted. A `_` prefix to dodge a JS builtin is
   forbidden: spell the Rails name and apply the `conventions.ts` collision
   rule.
