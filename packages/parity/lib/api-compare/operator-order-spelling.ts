/**
 * Per-CLASS resolution of Ruby OPERATOR methods (`[]`, `==`, `<=>`, …) to their
 * TS spelling for the method-ORDER manifest (build-rails-file-structure-manifest.ts).
 *
 * api-compare's `rubyMethodToTs` returns `null` for every operator (they carry
 * no canonical camelCase spelling), so an operator a Rails class defines has a
 * real source POSITION but no mapping — the manifest builder would treat its TS
 * port as an unmapped helper and shove it past the mapped block, degrading
 * fidelity (e.g. `Arel::Table#[]` at table.rb:82, between `having`:78 and
 * `hash`:88, ports to `table.ts` `get` but sorts last).
 *
 * A name-only GLOBAL map is unsafe: `[]` ports to `get` in `Arel::Table` /
 * `ActiveModel::Errors` / `LazyAttributeHash`, but to `getAttribute` in
 * `ActiveModel::AttributeSet` — where `get` (attribute-set.ts) is instead
 * a non-Rails Map-compat invention. Mapping `[]`→`get` globally would promote
 * that invention into Rails' `[]` slot (tried and reverted in #5030). So the
 * table is keyed per Ruby fqn: each (fqn, operator) resolves to the spelling
 * that class's port actually uses. An operator not listed here for a class stays
 * unmapped and sorts after the mapped block, exactly as before.
 *
 * Each entry is verified against BOTH the Rails source position and the actual
 * TS class member; only add an operator once the port's spelling is confirmed.
 */
import { OPERATORS } from "@blazetrails/parity/conventions";

// (Ruby fqn) → (operator) → ordered TS spelling candidates. Candidates mirror
// `rubyMethodToTs`'s multi-name shape: the rule filters to spellings actually
// present in the container, so listing more than one is a safe no-op.
export const OPERATOR_SPELLING_BY_FQN: Record<string, Record<string, string[]>> = {
  "Builder::XmlBase": {
    "<<": ["append"],
  },
  "Nokogiri::XML::Builder": { "[]": ["get"], "<<": ["append"] },
  "ActiveSupport::Inflector::Inflections::Uncountables": { "<<": ["append"], "==": ["equals"] },
  "Nokogiri::XML::Builder::NodeBuilder": { "[]": ["get"], "[]=": ["set"] },
  // arel/math.rb:5-41 — the arithmetic/bitwise mixin. Every operator has a
  // named counterpart on math.ts's `Math` mixin object, one per Ruby `def`:
  // `*`:5 `+`:9 `-`:13 `/`:17 `&`:21 `|`:25 `^`:29 `<<`:33 `>>`:37 `~@`:41.
  // math.ts ports the mixin as an object literal, which the ORDER rule (it
  // reads top-level function declarations only) reports as a dropped bucket —
  // the pin is what makes that drop visible rather than silent, so keep it.
  "Arel::Math": {
    "*": ["multiply"],
    "+": ["add"],
    "-": ["subtract"],
    "/": ["divide"],
    "&": ["bitwiseAnd"],
    "|": ["bitwiseOr"],
    "^": ["bitwiseXor"],
    "<<": ["bitwiseShiftLeft"],
    ">>": ["bitwiseShiftRight"],
    "~@": ["bitwiseNot"],
  },
  "CBOR::Buffer": { "<<": ["append"] },
  "Chronic::Repeater": { "<=>": ["compareTo"] },
  "Kredis::Types::Hash": { "[]": ["get"], "[]=": ["set"] },
  "Kredis::Types::List": { "<<": ["push"] },
  "Kredis::Types::OrderedSet": { "<<": ["push"] },
  "Kredis::Types::Set": { "<<": ["push"] },
  "Kredis::Types::UniqueList": { "<<": ["push"] },
  "LetterOpener::Message": { "<=>": ["compareTo"] },
  "Rack::Cookies::CookieJar": { "[]": ["get"], "[]=": ["set"] },
  "Rack::ExpectationCascade": { "<<": ["append"] },
  "Rack::RouteExceptions": { "self.[]=": ["set"] },
  "Rake::EarlyTime": { "<=>": ["compareTo"] },
  "Rake::LateTime": { "<=>": ["compareTo"] },
  "TZInfo::Timestamp": { "<=>": ["compareTo"] },
  "JWT::JWK::KeyBase": { "==": ["equals"], "<=>": ["compareTo"], "[]": ["get"], "[]=": ["set"] },
  // ruby-jwt jwk/set.rb:73-75 `alias | union`, `alias + union`, `alias << add`.
  "JWT::JWK::Set": { "==": ["equals"], "|": ["union"], "+": ["plus"], "<<": ["append"] },
  "TZInfo::Timezone": { "<=>": ["compareTo"], "=~": ["matchOperator"] },
  "Flipper::SemVer": { "<=>": ["compareTo"] },
  UserAgent: { "<=>": ["compareTo"] },
  "UserAgent::Browsers::Base": { "<=>": ["compareTo"] },
  "UserAgent::Version": { "==": ["equals"], "<=>": ["compareTo"] },
  "UserAgent::Comparable": {
    "<": ["lessThan"],
    "<=": ["lessThanOrEqual"],
    "==": ["equals"],
    ">": ["greaterThan"],
    ">=": ["greaterThanOrEqual"],
  },
  "PG::Result": { "[]": ["get"] },
  "LogStash::Event": { "[]": ["get"], "[]=": ["set"] },
  "Chronic::RepeaterTime::Tick": { "*": ["multiply"] },
  "EtOrbi::EoTime": {
    "==": ["equals"],
    ">": ["gt"],
    ">=": ["gteq"],
    "<": ["lt"],
    "<=": ["lteq"],
    "<=>": ["compareTo"],
    "+": ["plus"],
    "-": ["minus"],
  },
  // connection_pool.rb WeakThreadKeyMap `def [](key)` → connection-pool.ts
  // `WeakThreadKeyMap#get`, and `def []=(key, value)` → `set`.
  "ActiveRecord::ConnectionAdapters::ConnectionPool::WeakThreadKeyMap": {
    "[]": ["get"],
    "[]=": ["set"],
  },
  // connection_pool.rb:179 LeaseRegistry `def [](context)` → connection-pool.ts
  // `LeaseRegistry#get`.
  "ActiveRecord::ConnectionAdapters::ConnectionPool::LeaseRegistry": { "[]": ["get"] },
  // fixtures.rb:724,728 FixtureSet `def [](x)` / `def []=(k, v)` → fixtures.ts
  // `FixtureSet#get` / `#set`.
  "ActiveRecord::FixtureSet": { "[]": ["get"], "[]=": ["set"] },
  // fixtures.rb:830 Fixture `def [](key)` → fixtures.ts `Fixture#get`.
  "ActiveRecord::Fixture": { "[]": ["get"] },
  // abstract/query_cache.rb:58 Store `def [](key)` → abstract/query-cache.ts `Store#get`.
  "ActiveRecord::ConnectionAdapters::QueryCache::Store": { "[]": ["get"] },
  // actionview template/types.rb:39 `def ==(type)` → template/types.ts
  // `SimpleType#equals` (the class Rails aliases to `Types` at :47), and the
  // singleton `def [](type)` inside `class << self` (:13-14) → `static get`.
  "ActionView::Template::SimpleType": { "self.[]": ["get"], "==": ["equals"] },
  // action_controller/metal/strong_parameters.rb:797 `def [](key)` →
  // metal/strong-parameters.ts `Parameters#get`, and :803 `def []=(key, value)` → `set`.
  "ActionController::Parameters": { "[]": ["get"], "[]=": ["set"] },
  "Nokogiri::XML::Document": { "<<": ["append"] },
  "Nokogiri::XML::Node": {
    "[]": ["get"],
    "<<": ["append"],
    "==": ["equals"],
    "<=>": ["compareTo"],
  },
  "Nokogiri::XML::Searchable": { ">": ["greaterThan"] },
  "ActionDispatch::Journey::Path::Pattern::MatchData": { "[]": ["at"] },
  "ActionDispatch::Journey::GTG::TransitionTable": { "[]=": ["set"] },
  // action_dispatch/http/headers.rb:63 `def [](key)` → http/headers.ts
  // `Headers#get`, and :68 `def []=(key, value)` → `set`.
  "ActionDispatch::Http::Headers": { "[]": ["get"], "[]=": ["set"] },
  // action_cable/connection/test_case.rb:34 `def []=(name, options)` → `set`.
  "ActionCable::Connection::TestCookies": { "[]=": ["set"] },
  // rack/headers.rb:91 `def self.[](*items)` → headers.ts `static get`, :110
  // `def [](key)` → `get`, and :114 `def []=(key, value)` → `set`.
  "Rake::LinkedList": { "==": ["equals"] },
  "Addressable::URI": { "==": ["equals"], "===": ["caseEquals"] },
  "Rake::TaskArguments": { "[]": ["get"] },
  "Rack::Headers": { "self.[]": ["get"], "[]": ["get"], "[]=": ["set"] },
  "Hashie::Mash": { "self.[]": ["get"], "[]": ["get"], "[]=": ["set"] },
  "Rack::Response": { "self.[]": ["get"] },
  // rackup/handler.rb:30 `def self.[](name)` → handler.ts `static aref`; the
  // `get` spelling is taken by `self.get` (:40).
  "Rackup::Handler": { "self.[]": ["aref"] },
  "Warden::Strategies": { "self.[]": ["get"] },
  "I18n::Locale::Fallbacks": { "[]": ["get"] },
  "I18n::Backend::KeyValue::SubtreeProxy": { "[]": ["get"] },
  "DidYouMean::DeprecatedMapping": { "[]=": ["set"] },
  "Rack::Multipart::ParamList": { "<<": ["push"] },
  "Rack::NullLogger": { "<<": ["append"] },
  "Auth::Sanitizer::SanitizedLogger": { "<<": ["append"] },
  "Rackup::Stream": { "<<": ["append"] },
  // action_dispatch/middleware/cookies.rb:345 `def [](name)` → middleware/cookies.ts
  // `CookieJar#get`, :379 `def []=(name, options)` → `set`; :513 / :525 on
  // `AbstractCookieJar` likewise.
  "ActionDispatch::Cookies::CookieJar": { "[]": ["get"], "[]=": ["set"] },
  "ActionDispatch::Cookies::AbstractCookieJar": { "[]": ["get"], "[]=": ["set"] },
  // action_dispatch/middleware/flash.rb:97 / :104 `FlashNow#[]=` / `#[]`, and
  // :163 / :169 `FlashHash#[]=` / `#[]` → middleware/flash.ts `set` / `get`.
  "ActionDispatch::Flash::FlashNow": { "[]": ["get"], "[]=": ["set"] },
  "ActionDispatch::Flash::FlashHash": { "[]": ["get"], "[]=": ["set"] },
  // action_dispatch/http/mime_type.rb:51 `def [](type)` inside `class << self`
  // → http/mime-type.ts `Mime.get`.
  Mime: { "self.[]": ["get"] },
  "MiniMagick::Image": { "[]": ["get"] },
  "MiniMagick::Image::Info": { "[]": ["get"] },
  "MiniMagick::Tool": { "<<": ["append"] },
  "Listen::Event::Queue": { "<<": ["append"] },
  "Mail::AddressContainer": { "<<": ["append"] },
  "Mail::CommonAddressField": { "<<": ["append"] },
  // mail/matchers/attachment_matchers.rb:17,29,40 `def ===(other)` →
  // matchers/attachment-matchers.ts `caseEquals`.
  "Mail::Matchers::AnyAttachmentMatcher": { "===": ["caseEquals"] },
  "Mail::Matchers::AttachmentFilenameMatcher": { "===": ["caseEquals"] },
  "Mail::Matchers::AttachmentMimeTypeMatcher": { "===": ["caseEquals"] },
  // arel/table.rb:82 `def [](name, table = self)` → table.ts `get`.
  "Arel::Table": { "[]": ["get"] },
  // arel/nodes/table_alias.rb:10 `def [](name)` → nodes/table-alias.ts `get`.
  "Arel::Nodes::TableAlias": { "[]": ["get"] },
  // active_model/errors.rb:229 `def [](attribute)` → errors.ts `get`.
  "ActiveModel::Errors": { "[]": ["get"] },
  // attribute_set/builder.rb:110 `def [](key)` → builder.ts
  // `LazyAttributeHash#get`, and :114 `def []=(key, value)` → `set`. Native
  // element access (`h[k]`, `h.k`, `h[k] = v`) is the default port of a Hash
  // `[]` / `[]=` (RFC 0190): both extractors record it as `ref:get` /
  // `assign:computed`, and no gate tells it from a `hashAref` / `hashAset`
  // call. Those two helpers are the DISPATCHING form, for a receiver that may
  // be this class or another non-Hash one, whose `[]` / `[]=` they send to
  // `get` / `set`. The class is declared at
  // builder.rb:94 directly under `module ActiveModel`, so its fqn is NOT nested
  // under `AttributeSet`. :134 `def ==(other)` → `equals`.
  "ActiveModel::LazyAttributeHash": {
    "[]": ["get"],
    "[]=": ["set"],
    "==": ["equals"],
  },
  // attribute_set.rb:16 `def [](name)` → attribute-set.ts `getAttribute`, and
  // :20 `def []=(name, value)` → `set`, which takes the `Attribute` Rails
  // stores (RFC 0115 retired the bare-value Map-compat sibling it used to be).
  // :106 `def ==(other)` → `equals`.
  "ActiveModel::AttributeSet": { "[]": ["getAttribute"], "[]=": ["set"], "==": ["equals"] },
  // attribute.rb:115 `def ==(other)` → attribute.ts `equals`.
  // actionpack/lib/action_dispatch/middleware/stack.rb:25-32 — the stack entry's
  // `==`, ported as `equals` in action-dispatch/middleware/stack.ts.
  "ActionDispatch::MiddlewareStack::Middleware": { "==": ["equals"] },
  "ActiveModel::Attribute": { "==": ["equals"] },
  // type/value.rb:121 `def ==(other)` → type/value.ts `equals`.
  "ActiveModel::Type::Value": { "==": ["equals"] },
  // error.rb:190 `def ==(other)` → error.ts `equals`.
  "ActiveModel::Error": { "==": ["equals"] },
  // naming.rb:151 `delegate :==, :===, :<=>, :=~, :"!~", :eql?, …, to: :name` →
  // naming.ts `equals`, `caseEquals`, `compare`, `matchOperator` and
  // `notMatchOperator` (`eql?` is not an operator; it ports as `eql` and
  // `rubyMethodToTs` already spells it).
  "ActiveModel::Name": {
    "==": ["equals"],
    "===": ["caseEquals"],
    "<=>": ["compare"],
    "=~": ["matchOperator"],
    "!~": ["notMatchOperator"],
  },
  // multibyte/chars.rb:53 `delegate :<=>, :=~, :match?, :acts_like_string?, to: :wrapped_string`
  // → chars.ts `compareTo` and `matchOperator` (`match?` is `isMatch`).
  "ActiveSupport::Multibyte::Chars": { "<=>": ["compareTo"], "=~": ["matchOperator"] },
  "Mail::Multibyte::Chars": {
    "<=>": ["compareTo"],
    "=~": ["matchOperator"],
    "[]": ["get"],
    "[]=": ["set"],
  },
  "ActiveSupport::TimeWithZone": { "<=>": ["compareTo"] },
  "ActiveSupport::TimeZone": { "<=>": ["compareTo"] },
  // abstract_adapter.rb:252 `def <=>(version_string)` → abstract-adapter.ts
  // `compare`. `Version` does `include Comparable`, so `>=` / `<` are derived
  // and have no TS member of their own.
  "ActiveRecord::ConnectionAdapters::AbstractAdapter::Version": { "<=>": ["compare"] },
  // core.rb:631 `def ==(comparison_object)` / :665 `def <=>(other_object)` →
  // core.ts `equals` / `compare`. The aliased `eql?` (:637) has no TS member.
  "ActiveRecord::Core": { "==": ["equals"], "<=>": ["compare"] },
  // association_relation.rb:14 `def ==(other)` → association-relation.ts `equals`.
  "ActiveRecord::AssociationRelation": { "==": ["equals"] },
  // reflection.rb:440 `def ==(other_aggregation)` → reflection.ts `equals`
  // (on `MacroReflection`, declared reflection.rb:369).
  "ActiveRecord::Reflection::MacroReflection": { "==": ["equals"] },
  // middleware/stack.rb:93 `def [](i)` → middleware/stack.ts `get`, the
  // `Arel::Table#[]` spelling.
  "ActionDispatch::MiddlewareStack": { "[]": ["get"] },
  "ChunkyPNG::Canvas": { "[]": ["get"], "[]=": ["set"] },
  "ChunkyPNG::Palette": { "[]": ["get"] },
  // relation/predicate_builder.rb:53 `def [](attr_name, value, operator = nil)`
  // → relation/predicate-builder.ts `get`, the `Arel::Table#[]` spelling.
  "ActiveRecord::PredicateBuilder": { "[]": ["get"] },
  // relation/delegation.rb:100-101 `delegate … :[], :&, :|, :+, :-, … to: :records`
  // → relation/delegation.ts `at` / `intersection` / `union` / `plus` /
  // `difference`: `[]` takes `ActiveRecord::Result`'s `at`, `|` / `+` the
  // `Relation::WhereClause` spellings, `&` / `-` Ruby `Array#intersection` /
  // `Array#difference`.
  "ActiveRecord::Delegation": {
    "[]": ["at"],
    "&": ["intersection"],
    "|": ["union"],
    "+": ["plus"],
    "-": ["difference"],
  },
  // relation/from_clause.rb:21 `def ==(other)` → relation/from-clause.ts `equals`.
  "ActiveRecord::Relation::FromClause": { "==": ["equals"] },
  // relation/where_clause.rb:14 `def +(other)` / :18 `def -(other)` / :22
  // `def |(other)` / :75 `def ==(other)` → relation/where-clause.ts `plus` /
  // `minus` / `union` / `equals`. `|` keeps the `union` spelling the class
  // already used for Ruby `Array#|`.
  "ActiveRecord::Relation::WhereClause": {
    "+": ["plus"],
    "-": ["minus"],
    "|": ["union"],
    "==": ["equals"],
  },
  // connection_adapters/mysql/type_metadata.rb:18 `def ==(other)` →
  // connection-adapters/mysql/type-metadata.ts `equals`.
  "ActiveRecord::ConnectionAdapters::MySQL::TypeMetadata": { "==": ["equals"] },
  // connection_adapters/postgresql/type_metadata.rb:20 `def ==(other)` →
  // connection-adapters/postgresql/type-metadata.ts `equals`.
  "ActiveRecord::ConnectionAdapters::PostgreSQL::TypeMetadata": { "==": ["equals"] },
  // connection_adapters/column.rb:75 `def ==(other)` →
  // connection-adapters/column.ts `Column#equals`. The aliased `eql?` and the
  // paired `hash` (:87) are SKIP_GROUPS members, so `==` is the only mapped
  // member of the trio.
  "ActiveRecord::ConnectionAdapters::Column": { "==": ["equals"] },
  // connection_adapters/sql_type_metadata.rb:19 `def ==(other)` →
  // connection-adapters/sql-type-metadata.ts `equals`.
  "ActiveRecord::ConnectionAdapters::SqlTypeMetadata": { "==": ["equals"] },
  // connection_adapters/postgresql/column.rb:64 `def ==(other)` →
  // connection-adapters/postgresql/column.ts `Column#equals`.
  "ActiveRecord::ConnectionAdapters::PostgreSQL::Column": { "==": ["equals"] },
  // connection_adapters/sqlite3/column.rb:46 `def ==(other)` →
  // connection-adapters/sqlite3/column.ts `Column#equals`.
  "ActiveRecord::ConnectionAdapters::SQLite3::Column": { "==": ["equals"] },
  // connection_adapters/postgresql/oid/array.rb:56 `def ==(other)` →
  // connection-adapters/postgresql/oid/array.ts `Array#equals`.
  "ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Array": { "==": ["equals"] },
  // connection_adapters/postgresql/oid/range.rb:47 `def ==(other)` →
  // connection-adapters/postgresql/oid/range.ts `Range#equals`.
  "ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Range": { "==": ["equals"] },
  // encryption/message.rb:21 `def ==(other_message)` →
  // encryption/message.ts `equals`.
  "ActiveRecord::Encryption::Message": { "==": ["equals"] },
  // active_model/type/binary.rb:56 `def ==(other)` →
  // activemodel/lib/type/binary.ts `Data#equals`.
  "ActiveModel::Type::Binary::Data": { "==": ["equals"] },
  // connection_adapters/postgresql/utils.rb:30 `def ==(o)` →
  // connection-adapters/postgresql/utils.ts `Name#equals`.
  "ActiveRecord::ConnectionAdapters::PostgreSQL::Name": { "==": ["equals"] },
  // attribute_methods.rb:415 `def [](attr_name)` / :428 `def []=(attr_name, value)`
  // → attribute-methods.ts `get` / `set`.
  "ActiveRecord::AttributeMethods": { "[]": ["get"], "[]=": ["set"] },
  // type/adapter_specific_registry.rb:63 `def <=>(other)` →
  // type/adapter-specific-registry.ts `Registration#compareTo`.
  "ActiveRecord::Type::Registration": { "<=>": ["compareTo"] },
  // migration.rb:629 `def self.[](version)` → migration.ts `static get`.
  "ActiveRecord::Migration": { "self.[]": ["get"] },
  // schema.rb:72 `def self.[](version)` → schema.ts `static get`.
  "ActiveRecord::Schema": { "self.[]": ["get"] },
  // internal_metadata.rb:47 `def [](key)` / :39 `def []=(key, value)` →
  // internal-metadata.ts `InternalMetadata#get` / `set`.
  "ActiveRecord::InternalMetadata": { "[]": ["get"], "[]=": ["set"] },
  // statement_cache.rb:72 `def <<(str)` →
  // statement-cache.ts `PartialQueryCollector#append`.
  "ActiveRecord::StatementCache::PartialQueryCollector": { "<<": ["append"] },
  // arel/collectors: `def <<(str)` at plain_string.rb:14, bind.rb:12,
  // composite.rb:20 and substitute_binds.rb:13 → `append` on each collector
  // class (`SQLString` inherits PlainString's).
  "Arel::Collectors::PlainString": { "<<": ["append"] },
  "Arel::Collectors::Bind": { "<<": ["append"] },
  "Arel::Collectors::Composite": { "<<": ["append"] },
  "Arel::Collectors::SubstituteBinds": { "<<": ["append"] },
  "Erubi::CaptureBlockEngine::Buffer": { "<<": ["append"], "|": ["bitwiseOr"] },
  // connection_adapters/statement_pool.rb:23 `def [](key)` / :31 `def []=(sql, stmt)`
  // → connection-adapters/statement-pool.ts `get` / `set`.
  "ActiveRecord::ConnectionAdapters::StatementPool": { "[]": ["get"], "[]=": ["set"] },
  // encryption/properties.rb:20 `delegate :==, :[], to: :data` / :50
  // `def []=(key, value)` → encryption/properties.ts `equals` / `get` / `set`.
  "ActiveRecord::Encryption::Properties": {
    "==": ["equals"],
    "[]": ["get"],
    "[]=": ["set"],
  },
  // abstract/schema_definitions.rb:421 `def [](name)` →
  // connection-adapters/abstract/schema-definitions.ts `TableDefinition#get`.
  "ActiveRecord::ConnectionAdapters::TableDefinition": { "[]": ["get"] },
  // result.rb:148 `def [](idx)` → result.ts `at` (Result declares no `at` in
  // Ruby, so the name is free).
  "ActiveRecord::Result": { "[]": ["at"] },
  // result.rb:58 `def ==(other)` / :80 `def [](column)` → result.ts `IndexedRow#equals`
  // / `IndexedRow#get`.
  "ActiveRecord::Result::IndexedRow": { "==": ["equals"], "[]": ["get"] },
  // messages/rotation_coordinator.rb:18 `def [](salt)` / :22 `def []=(salt, codec)`
  // → messages/rotation-coordinator.ts `get` / `set`.
  "ActiveSupport::Messages::RotationCoordinator": { "[]": ["get"], "[]=": ["set"] },
  // core_ext/range/compare_range.rb:16 `def ===(value)` →
  // core-ext/range/compare-range.ts `caseEquals` (the `include?` sibling at :42
  // maps through `rubyMethodToTs` as `isInclude` and needs no pin).
  "ActiveSupport::CompareWithRange": { "===": ["caseEquals"] },
  // rack-session abstract/id.rb:88 `def [](key)` → abstract/id.ts
  // `SessionHash#get`.
  "Rack::Session::Abstract::SessionHash": { "[]": ["get"] },
  // rack-session abstract/id.rb:462 `def [](key)` → abstract/id.ts
  // `SecureSessionHash#get`.
  "Rack::Session::Abstract::PersistedSecure::SecureSessionHash": { "[]": ["get"] },
  // railties configuration.rb:94 `def +(other)` → trailties configuration.ts
  // `MiddlewareStackProxy#plus`, the spelling `Relation::WhereClause` already
  // uses for Ruby `+`.
  "Rails::Configuration::MiddlewareStackProxy": { "+": ["plus"] },
  // rack-test cookie_jar.rb:106 `def <=>(other)` → cookie-jar.ts
  // `Cookie#spaceship`.
  "Rack::Test::Cookie": { "<=>": ["spaceship"] },
  // rack-test cookie_jar.rb:150 `def [](name)` / :160 `def []=(name, value)` /
  // :197 `def <<(new_cookie)` → cookie-jar.ts `CookieJar#get` / `set` / `push`.
  "Rack::Test::CookieJar": { "[]": ["get"], "[]=": ["set"], "<<": ["push"] },
  // thor core_ext/hash_with_indifferent_access.rb:18 `def [](key)` / :22
  // `def []=(key, value)` → core-ext/hash-with-indifferent-access.ts
  // `HashWithIndifferentAccess#get` / `set`.
  "Thor::CoreExt::HashWithIndifferentAccess": { "[]": ["get"], "[]=": ["set"] },
};

// `fqn#operator` keys this process has actually resolved. A key that is never
// resolved during a full manifest build is DEAD — the fqn (or the operator on
// it) does not exist in the Ruby API extract, so the entry silently does
// nothing. That is not hypothetical: the original
// `ActiveModel::AttributeSet::LazyAttributeHash` key never matched, because
// builder.rb:94 declares the class directly under `module ActiveModel`.
const usedKeys = new Set<string>();

/**
 * TS spelling candidates for a Ruby operator method on a given class, or
 * `undefined` when `name` is not an operator or the class has no verified entry.
 *
 * A singleton operator (`def self.[](version)`) is keyed `self.<op>`. `isStatic`
 * selects the arm when the caller knows which one it holds; a caller that does
 * not (the compare/extra walks, which merge instance and class methods) gets
 * the instance entry first and the singleton entry otherwise.
 */
export function operatorSpelling(
  fqn: string,
  name: string,
  isStatic?: boolean,
): string[] | undefined {
  if (!OPERATORS.has(name)) return undefined;
  const ops = OPERATOR_SPELLING_BY_FQN[fqn];
  if (ops === undefined) return undefined;
  const keys =
    isStatic === true ? [`self.${name}`] : isStatic === false ? [name] : [name, `self.${name}`];
  for (const key of keys) {
    const spelling = ops[key];
    if (spelling) {
      usedKeys.add(`${fqn}#${key}`);
      return spelling;
    }
  }
  return undefined;
}

/**
 * `fqn#operator` keys never resolved since the last {@link resetOperatorSpellingUsage}.
 * Meaningful only after a FULL pass over the Ruby API (the manifest build), where
 * anything left over is a typo'd fqn or an operator the class no longer defines.
 */
export function unusedOperatorSpellings(): string[] {
  const unused: string[] = [];
  for (const [fqn, ops] of Object.entries(OPERATOR_SPELLING_BY_FQN)) {
    for (const op of Object.keys(ops)) {
      if (!usedKeys.has(`${fqn}#${op}`)) unused.push(`${fqn}#${op}`);
    }
  }
  return unused;
}

/** Clears resolution tracking, so a second pass starts from a clean slate. */
export function resetOperatorSpellingUsage(): void {
  usedKeys.clear();
}
