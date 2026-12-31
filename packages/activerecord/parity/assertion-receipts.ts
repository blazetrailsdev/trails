import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const dumpedRange = (test: string, ...rows: (readonly [line: number, dumped: string])[]) => ({
  [`activerecord:adapters/postgresql/range_test.rb › PostgresqlRangeTest › type cast for schema with ${test}`]:
    rows.map(([line, dumped]) => ({
      kind: "assert_equal",
      value: `s:${dumped}`,
      as: "assert_equal",
      reason: `adapters/postgresql/range_test.rb:${line} asserts the Ruby literal \`${dumped}\` — the dump is a TypeScript file, which has no range literal`,
    })),
});

export const activerecord: Record<string, AssertionReceipt[]> = {
  ...dumpedRange("date subtype", [666, '"2024-01-01"..."2025-01-01"']),
  ...dumpedRange("infinity", [682, "-::Float::INFINITY..::Float::INFINITY"]),
  ...dumpedRange(
    "infinity date range",
    [699, '-::Float::INFINITY..."2025-01-01"'],
    [701, '"2024-01-01"...::Float::INFINITY'],
  ),
  ...dumpedRange("integer subtype", [658, "1...10"], [659, "1..10"]),
  ...dumpedRange("nil bounds", [691, "nil..10"], [692, "1..nil"]),
  ...dumpedRange("nil date range", [709, 'nil..."2025-01-01"'], [711, '"2024-01-01"...nil']),
  ...dumpedRange("timestamp subtype", [674, '"2024-01-01 00:00:00"..."2025-01-01 00:00:00"']),
  "activerecord:adapters/sqlite3/sqlite3_adapter_test.rb › SQLite3AdapterTest › schema dump with multiline expression index":
    [
      {
        kind: "assert_includes",
        value: 's:t.index "number % 10", name: "expression"',
        as: "assert_includes",
        reason:
          'adapters/sqlite3/sqlite3_adapter_test.rb:790 `assert_includes stream.string, \'t.index "number % 10", name: "expression"\'` — the dump is a TypeScript call, so its options are one braced object literal (CLAUDE.md, "A dumped statement wraps its trailing options in braces")',
      },
    ],
  "activerecord:adapters/sqlite3/sqlite3_adapter_test.rb › SQLite3AdapterTest › type cast should not mutate encoding":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'adapters/sqlite3/sqlite3_adapter_test.rb:485 `assert_equal Encoding::ASCII_8BIT, name.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "activerecord:asynchronous_queries_test.rb › AsynchronousQueriesTest › async select all": [
    {
      kind: "assert_kind_of",
      value: null,
      as: null,
      reason:
        'asynchronous_queries_test.rb:107 `assert_kind_of ActiveRecord::FutureResult::Complete, future_result` — on an in-memory database the fallback query is a promise, and a promise resolving to a thenable `FutureResult::Complete` unwraps it to the Result (CLAUDE.md, "`ActiveRecord::Promise` is the native promise")',
    },
  ],
  "activerecord:attribute_methods_test.rb › AttributeMethodsTest › attribute keys on a new instance":
    [
      {
        kind: "assert_raise",
        value: null,
        as: null,
        reason:
          'attribute_methods_test.rb:166 `assert_raise(NoMethodError) { t.title2 }` — an undefined name on a record reads `undefined`; the raise comes from `method_missing`, which needs a Proxy (CLAUDE.md, "Records are not Proxies")',
      },
    ],
  "activerecord:attribute_methods_test.rb › AttributeMethodsTest › non-attribute read and write": [
    {
      kind: "assert_raise",
      value: null,
      as: null,
      reason:
        'attribute_methods_test.rb:644 `assert_raise(NoMethodError) { topic.mumbo }` — an undefined name on a record reads `undefined` (CLAUDE.md, "Records are not Proxies")',
    },
    {
      kind: "assert_raise",
      value: null,
      as: null,
      reason:
        'attribute_methods_test.rb:645 `assert_raise(NoMethodError) { topic.mumbo = 5 }` — an undefined name assigned on a record creates an own property (CLAUDE.md, "Records are not Proxies")',
    },
  ],
  "activerecord:attribute_methods_test.rb › AttributeMethodsTest › undeclared attribute method does not affect respond_to? and method_missing":
    [
      {
        kind: "assert_raise",
        value: null,
        as: null,
        reason:
          'attribute_methods_test.rb:653 `assert_raise(NoMethodError) { topic.title_hello_world }` — an undefined name on a record reads `undefined` (CLAUDE.md, "Records are not Proxies")',
      },
    ],
  "activerecord:attributes_test.rb › CustomPropertiesTest › overloaded properties save": [
    {
      kind: "assert_kind_of",
      value: null,
      as: "assert_equal",
      reason:
        "attributes_test.rb:43 `assert_kind_of Integer` — a JS number has no Integer class; the port asserts `Number.isInteger(...)` equals true",
    },
    {
      kind: "assert_kind_of",
      value: null,
      as: "assert_equal",
      reason:
        'attributes_test.rb:45 `assert_kind_of Float` — a JS number has no Float class; the port asserts `rbObjClassname(...)` equals "Float", the boxed Float seat FloatType#castValue produces',
    },
  ],
  "activerecord:base_test.rb › BasicsTest › dup": [
    {
      kind: "assert_equal",
      value: "s:c",
      as: null,
      reason:
        'base_test.rb:991 `assert_equal("c", duped_topic.title)` — reads the `duped_topic.title.replace "c"` of :979 back after save; a JS string cannot be mutated in place (docs/porting/strings.md, "Ruby Strings are JS string primitives")',
    },
  ],
  "activerecord:connection_adapters/schema_cache_test.rb › SchemaCacheTest › yaml load 8 0 dump without cast type still get the right one":
    [
      {
        kind: "assert_queries_count",
        value: null,
        as: "assert_no_queries",
        reason:
          'connection_adapters/schema_cache_test.rb:187 `assert_queries_count(include_schema: true)` counts PostgreSQL `lookup_cast_type`\'s `::regtype::oid` query (postgresql/quoting.rb:191-193); trails warms that fact and peeks it (packages/activerecord/CLAUDE.md, "Adapter facts are prewarmed and peeked")',
      },
    ],
  "activerecord:connection_adapters/standalone_connection_test.rb › StandaloneConnectionTest › async fallback":
    [
      {
        kind: "assert_instance_of",
        value: null,
        as: null,
        reason:
          'connection_adapters/standalone_connection_test.rb:23 `assert_instance_of FutureResult::Complete, result` — the fallback query is awaited, and a promise resolving to a thenable `FutureResult::Complete` unwraps it to the Result (CLAUDE.md, "`ActiveRecord::Promise` is the native promise")',
      },
    ],
  "activerecord:connection_pool_test.rb › pin connection nesting lock": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'connection_pool_test.rb:954 `assert_equal ActiveSupport::Concurrency::NullLock, @pool.lease_connection.lock` — a connection nothing has pinned holds a monitor, not `NullLock` (packages/activerecord/CLAUDE.md, "The adapter lock defaults to a monitor, not `NullLock`")',
    },
  ],
  "activerecord:connection_pool_test.rb › pin connection nesting lock inverse": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'connection_pool_test.rb:971 `assert_equal ActiveSupport::Concurrency::NullLock, @pool.lease_connection.lock` — a connection nothing has pinned holds a monitor, not `NullLock` (packages/activerecord/CLAUDE.md, "The adapter lock defaults to a monitor, not `NullLock`")',
    },
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'connection_pool_test.rb:974 `assert_equal ActiveSupport::Concurrency::NullLock, @pool.lease_connection.lock` — a connection nothing has pinned holds a monitor, not `NullLock` (packages/activerecord/CLAUDE.md, "The adapter lock defaults to a monitor, not `NullLock`")',
    },
  ],
  "activerecord:connection_pool_test.rb › pin connection synchronize the connection": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        'connection_pool_test.rb:906 `assert_equal ActiveSupport::Concurrency::NullLock, @pool.lease_connection.lock` — a connection nothing has pinned holds a monitor, not `NullLock` (packages/activerecord/CLAUDE.md, "The adapter lock defaults to a monitor, not `NullLock`")',
    },
  ],
  "activerecord:encryption/message_serializer_test.rb › ActiveRecord::Encryption::MessageSerializerTest › won't load classes from JSON":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'encryption/message_serializer_test.rb:32 `assert_equal(data.stringify_keys, JSON.load(class_loading_payload))` — the `JSON::VERSION >= "3"` arm; ruby-compat\'s `JSON` ports the json 2.7.2 bundled with Ruby (`vendor/ruby/v3.3.11/ext/json/lib/json/version.rb:4`), so the `< "3"` arm is the one taken',
      },
    ],
  "activerecord:fixtures_test.rb › FixturesWithoutInstantiationTest › visibility of accessor method":
    [
      {
        kind: "assert_equal",
        value: "b:false",
        as: null,
        reason:
          'fixtures_test.rb:771 `assert_equal false, respond_to?(:topics, false)` — a JS method entry carries no visibility, so a fixture accessor answers `respond_to?` at both `include_private` values (docs/porting/visibility.md, "Method visibility is compile-time only")',
      },
    ],
  "activerecord:relations_test.rb › RelationTest › delegations do not leak to other classes": [
    {
      kind: "assert",
      value: null,
      as: null,
      reason:
        "relations_test.rb:2263 `assert Topic.all.class.method_defined?(:by_lifo)` — trails generates no relation delegator; a delegated class method answers through the Relation Proxy's miss path (RFC 0266, question 2, option C)",
    },
  ],
  "activerecord:schema_dumper_test.rb › SchemaDumperTest › schema dumps index visibility": [
    {
      kind: "assert_equal",
      value: 's:t.index ["firm_id", "client_of"], name: "company_disabled_index", enabled: false',
      as: "assert_equal",
      reason:
        'schema_dumper_test.rb:224 `assert_equal \'t.index ["firm_id", "client_of"], name: "company_disabled_index", enabled: false\', index_definition` — the dump is a TypeScript call, so its options are one braced object literal (CLAUDE.md, "A dumped statement wraps its trailing options in braces")',
    },
  ],
};
