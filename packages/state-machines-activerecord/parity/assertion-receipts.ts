import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const stateMachinesActiverecord: Record<string, AssertionReceipt[]> = {
  "state-machines-activerecord:machine_with_enum_integration_test.rb › MachineWithEnumIntegrationTest › should detect existing enum methods":
    [
      {
        kind: "assert_includes",
        value: "s:pending?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:64 `assert_includes original_methods, 'pending?'` — a JS method name cannot hold `!` or `?`, so `pending?` is `isPending` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:processing?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:65 `assert_includes original_methods, 'processing?'` — a JS method name cannot hold `!` or `?`, so `processing?` is `isProcessing` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:completed?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:66 `assert_includes original_methods, 'completed?'` — a JS method name cannot hold `!` or `?`, so `completed?` is `isCompleted` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:failed?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:67 `assert_includes original_methods, 'failed?'` — a JS method name cannot hold `!` or `?`, so `failed?` is `isFailed` (docs/ruby-ts-conventions.md)",
      },
    ],
  "state-machines-activerecord:machine_with_enum_integration_test.rb › MachineWithEnumIntegrationTest › should generate methods with a custom enum prefix and no scopes":
    [
      {
        kind: "assert_includes",
        value: "s:machine_pending?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:248 `assert_includes machine.state_machine_methods, 'machine_pending?'` — a JS method name cannot hold `!` or `?`, so `machine_pending?` is `isMachinePending` (docs/ruby-ts-conventions.md)",
      },
    ],
  "state-machines-activerecord:machine_with_enum_integration_test.rb › MachineWithEnumIntegrationTest › should generate prefixed method names for enum integration":
    [
      {
        kind: "assert_equal",
        value: "s:status_pending?",
        as: "assert_equal",
        reason:
          "machine_with_enum_integration_test.rb:75 `assert_equal 'status_pending?', machine.send(:generate_state_method_name, 'pending', :predicate)` — a JS method name cannot hold `!` or `?`, so `status_pending?` is `isStatusPending` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_equal",
        value: "s:status_processing!",
        as: "assert_equal",
        reason:
          "machine_with_enum_integration_test.rb:76 `assert_equal 'status_processing!', machine.send(:generate_state_method_name, 'processing', :bang)` — a JS method name cannot hold `!` or `?`, so `status_processing!` is `statusProcessingBang` (docs/ruby-ts-conventions.md)",
      },
    ],
  "state-machines-activerecord:machine_with_enum_integration_test.rb › MachineWithEnumIntegrationTest › should track generated methods for introspection":
    [
      {
        kind: "assert_includes",
        value: "s:status_pending?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:209 `assert_includes generated_methods, 'status_pending?'` — a JS method name cannot hold `!` or `?`, so `status_pending?` is `isStatusPending` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_processing?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:210 `assert_includes generated_methods, 'status_processing?'` — a JS method name cannot hold `!` or `?`, so `status_processing?` is `isStatusProcessing` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_completed?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:211 `assert_includes generated_methods, 'status_completed?'` — a JS method name cannot hold `!` or `?`, so `status_completed?` is `isStatusCompleted` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_failed?",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:212 `assert_includes generated_methods, 'status_failed?'` — a JS method name cannot hold `!` or `?`, so `status_failed?` is `isStatusFailed` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_pending!",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:214 `assert_includes generated_methods, 'status_pending!'` — a JS method name cannot hold `!` or `?`, so `status_pending!` is `statusPendingBang` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_processing!",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:215 `assert_includes generated_methods, 'status_processing!'` — a JS method name cannot hold `!` or `?`, so `status_processing!` is `statusProcessingBang` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_completed!",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:216 `assert_includes generated_methods, 'status_completed!'` — a JS method name cannot hold `!` or `?`, so `status_completed!` is `statusCompletedBang` (docs/ruby-ts-conventions.md)",
      },
      {
        kind: "assert_includes",
        value: "s:status_failed!",
        as: "assert_includes",
        reason:
          "machine_with_enum_integration_test.rb:217 `assert_includes generated_methods, 'status_failed!'` — a JS method name cannot hold `!` or `?`, so `status_failed!` is `statusFailedBang` (docs/ruby-ts-conventions.md)",
      },
    ],
  "state-machines-activerecord:machine_with_transient_state_attribute_test.rb › should initialize state before after initialize":
    [
      {
        kind: "assert_equal",
        value: "s:two",
        as: "assert_equal",
        reason:
          "machine_with_transient_state_attribute_test.rb:91 `assert_equal 'two', @model.find(id).status` — the hook fires `one_to_two` inside `initialize`; firing is async and a JS constructor cannot await, so the port asserts the state the hook reads (packages/state-machines-activerecord/CLAUDE.md, \"An `after_initialize` hook cannot fire an event\")",
      },
    ],
};
