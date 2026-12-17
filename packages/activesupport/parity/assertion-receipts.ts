import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const activesupport: Record<string, AssertionReceipt[]> = {
  "activesupport:core_ext/duration_test.rb › DurationTest › is a": [
    {
      kind: "assert_kind_of",
      value: null,
      as: "assert",
      reason:
        "core_ext/duration_test.rb:17 `assert_kind_of Numeric` — a Duration is an object and cannot be `instanceof` the JS `Number` builtin; the port asserts `d.isKindOf(Number)`, which is Rails' `value.is_a?(klass)` (duration.rb:330-332)",
    },
    {
      kind: "assert_kind_of",
      value: null,
      as: "assert",
      reason:
        "core_ext/duration_test.rb:18 `assert_kind_of Integer` — a JS number has no Integer class; the port asserts `Number.isInteger(d.toI())`",
    },
  ],
  "activesupport:core_ext/kernel/concern_test.rb › KernelConcernTest › may be defined at toplevel":
    [
      {
        kind: "assert_kind_of",
        value: null,
        as: "assert_equal",
        reason:
          'core_ext/kernel/concern_test.rb:9 `assert_kind_of ActiveSupport::Concern, ::ToplevelConcern` — `Concern` is a plain-object module (docs/porting/modules.md, "A Ruby module is a JS object or a JS class"), which no JS `instanceof` can test; the port asserts `rbObjIsKindOf(mod, Concern)` equals true',
      },
    ],
  "activesupport:core_ext/module_test.rb › ModuleTest › delegation arity to self class": [
    {
      kind: "assert_equal",
      value: "n:-1",
      as: null,
      reason:
        'module_test.rb:662 `assert_equal(-1, d.instance_method(:opt).arity)` — `Function.length` cannot express a method that takes any number of arguments (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
    {
      kind: "assert_equal",
      value: "n:-1",
      as: null,
      reason:
        'module_test.rb:663 `assert_equal(-1, d.instance_method(:kwargs).arity)` — `Function.length` cannot express a method that takes any number of arguments (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
    {
      kind: "assert_equal",
      value: "n:-1",
      as: null,
      reason:
        'module_test.rb:664 `assert_equal(-1, d.instance_method(:kwargs_with_block).arity)` — `Function.length` cannot express a method that takes any number of arguments (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
    {
      kind: "assert_equal",
      value: "n:-1",
      as: null,
      reason:
        'module_test.rb:665 `assert_equal(-1, d.instance_method(:opt_kwargs).arity)` — `Function.length` cannot express a method that takes any number of arguments (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
    {
      kind: "assert_equal",
      value: "n:-1",
      as: null,
      reason:
        'module_test.rb:666 `assert_equal(-1, d.instance_method(:opt_kwargs_with_block).arity)` — `Function.length` cannot express a method that takes any number of arguments (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
  ],
  "activesupport:core_ext/string_ext_test.rb › CoreExtStringMultibyteTest › string should recognize utf8 strings":
    [
      {
        kind: "assert_not_predicate",
        value: null,
        as: null,
        reason:
          'core_ext/string_ext_test.rb:799 `EUC_JP_STRING` — a JS string carries no encoding tag, so `"さよなら".encode("EUC-JP")` has no JS value distinct from the UTF-8 string (ruby-compat/lib/string/force-encoding.ts)',
      },
    ],
  "activesupport:json/encoding_test.rb › TestJSONEncoding › utf8 string encoded properly": [
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        "json/encoding_test.rb:77 `result.encoding` — a JS string carries no encoding tag (ruby-compat/lib/string/force-encoding.ts)",
    },
    {
      kind: "assert_equal",
      value: null,
      as: null,
      reason:
        "json/encoding_test.rb:81 `result.encoding` — a JS string carries no encoding tag (ruby-compat/lib/string/force-encoding.ts)",
    },
  ],
  "activesupport:log_subscriber_test.rb › SyncLogSubscriberTest › event attributes": [
    {
      kind: "assert_operator",
      value: null,
      as: null,
      reason:
        'log_subscriber_test.rb:101 `assert_operator event.allocations, :>, 0` — V8 reports heap occupancy, not a monotonic allocated-object count, so `Event#allocations` answers 0 (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
  ],
  "activesupport:message_pack/cache_serializer_test.rb › roundtrips ActiveSupport::SafeBuffer preserving encoding":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'message_pack/shared_serializer_tests.rb:156 `assert_equal Encoding::UTF_8, deserialized.encoding` — a JS string has no encoding (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "activesupport:message_pack/cache_serializer_test.rb › roundtrips ActiveSupport::SafeBuffer preserving html_safe?":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'message_pack/shared_serializer_tests.rb:165 `assert_equal Encoding::UTF_8, deserialized.encoding` — a JS string has no encoding (docs/porting/strings.md, "A String has no encoding tag either")',
      },
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'message_pack/shared_serializer_tests.rb:174 `assert_equal Encoding::UTF_8, deserialized.encoding` — a JS string has no encoding (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "activesupport:message_pack/serializer_test.rb › roundtrips ActiveSupport::SafeBuffer preserving encoding":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'message_pack/shared_serializer_tests.rb:156 `assert_equal Encoding::UTF_8, deserialized.encoding` — a JS string has no encoding (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "activesupport:message_pack/serializer_test.rb › roundtrips ActiveSupport::SafeBuffer preserving html_safe?":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'message_pack/shared_serializer_tests.rb:165 `assert_equal Encoding::UTF_8, deserialized.encoding` — a JS string has no encoding (docs/porting/strings.md, "A String has no encoding tag either")',
      },
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'message_pack/shared_serializer_tests.rb:174 `assert_equal Encoding::UTF_8, deserialized.encoding` — a JS string has no encoding (docs/porting/strings.md, "A String has no encoding tag either")',
      },
    ],
  "activesupport:notifications_test.rb › SubscribeEventObjectsTest › subscribe events": [
    {
      kind: "assert_operator",
      value: null,
      as: null,
      reason:
        'notifications_test.rb:38 `assert_operator event.allocations, :>, 0` — V8 reports heap occupancy, not a monotonic allocated-object count, so `Event#allocations` answers 0 (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
  ],
  "activesupport:notifications_test.rb › SubscribeEventObjectsTest › subscribe via top level api": [
    {
      kind: "assert_operator",
      value: null,
      as: null,
      reason:
        'notifications_test.rb:79 `assert_operator event.allocations, :>=, 100` — V8 reports heap occupancy, not a monotonic allocated-object count, so `Event#allocations` answers 0 (docs/porting/runtime-facts.md, "Runtime facts Node does not expose")',
    },
  ],
  "activesupport:safe_buffer_test.rb › SafeBufferTest › Should not fail if the returned object is not a string":
    [
      {
        kind: "assert_kind_of",
        value: null,
        as: "assert_nil",
        reason:
          "safe_buffer_test.rb:195 `assert_kind_of NilClass` — JS `null` is not an instance of any class, and nil is NilClass's only instance, so the check is `assert_nil`",
      },
    ],
};
