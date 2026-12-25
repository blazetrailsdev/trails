import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const stateMachines: Record<string, AssertionReceipt[]> = {
  "state-machines:unit/branch/branch_with_conflicting_conditionals_test.rb › BranchWithConflictingConditionalsTest › should match if if is true and unless is false":
    [
      {
        kind: "assert_match",
        value: null,
        as: "assert",
        reason:
          "unit/branch/branch_with_conflicting_conditionals_test.rb:13 `assert_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_conflicting_conditionals_test.rb › BranchWithConflictingConditionalsTest › should not match if if is false and unless is false":
    [
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_conflicting_conditionals_test.rb:25 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_conflicting_conditionals_test.rb › BranchWithConflictingConditionalsTest › should not match if if is false and unless is true":
    [
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_conflicting_conditionals_test.rb:19 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_conflicting_conditionals_test.rb › BranchWithConflictingConditionalsTest › should not match if if is true and unless is true":
    [
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_conflicting_conditionals_test.rb:31 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_multiple_if_conditionals_test.rb › BranchWithMultipleIfConditionalsTest › should match if all are true":
    [
      {
        kind: "assert_match",
        value: null,
        as: "assert",
        reason:
          "unit/branch/branch_with_multiple_if_conditionals_test.rb:13 `assert_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_multiple_if_conditionals_test.rb › BranchWithMultipleIfConditionalsTest › should not match if any are false":
    [
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_multiple_if_conditionals_test.rb:19 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_multiple_if_conditionals_test.rb:23 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_multiple_unless_conditionals_test.rb › BranchWithMultipleUnlessConditionalsTest › should match if all are false":
    [
      {
        kind: "assert_match",
        value: null,
        as: "assert",
        reason:
          "unit/branch/branch_with_multiple_unless_conditionals_test.rb:13 `assert_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/branch/branch_with_multiple_unless_conditionals_test.rb › BranchWithMultipleUnlessConditionalsTest › should not match if any are true":
    [
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_multiple_unless_conditionals_test.rb:19 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
      {
        kind: "refute_match",
        value: null,
        as: "refute",
        reason:
          "unit/branch/branch_with_multiple_unless_conditionals_test.rb:23 `refute_match branch, @object` — toMatch takes a RegExp: JS has no `=~` operator for an object to answer, so `Branch`'s `alias =~ matches?` (state_machines/branch.rb:136), which `assert_match` calls, has no matcher; the port asserts the awaited `matches`",
      },
    ],
  "state-machines:unit/event/event_transitions_test.rb › EventTransitionsTest › should not allow except on option":
    [
      {
        kind: "assert_equal",
        value:
          "s:Unknown key: :except_on. Valid keys are: :from, :to, :except_from, :except_to, :if, :unless, :if_state, :unless_state, :if_all_states, :unless_all_states, :if_any_state, :unless_any_state",
        as: "assert_equal",
        reason:
          'unit/event/event_transitions_test.rb:29 `assert_equal \'Unknown key: :except_on. Valid keys are: :from, :to, :except_from, :except_t` — the port takes conditions in a second argument, so a state may be named `on` (packages/state-machines/CLAUDE.md, "`transition` takes its conditions as a second argument"), and the message lists only the keys that argument accepts; the port asserts that message',
      },
    ],
  "state-machines:unit/event/event_transitions_test.rb › EventTransitionsTest › should not allow on option":
    [
      {
        kind: "assert_equal",
        value:
          "s:Unknown key: :on. Valid keys are: :from, :to, :except_from, :except_to, :if, :unless, :if_state, :unless_state, :if_all_states, :unless_all_states, :if_any_state, :unless_any_state",
        as: "assert_equal",
        reason:
          'unit/event/event_transitions_test.rb:17 `assert_equal \'Unknown key: :on. Valid keys are: :from, :to, :except_from, :except_to, :if,` — the port takes conditions in a second argument, so a state may be named `on` (packages/state-machines/CLAUDE.md, "`transition` takes its conditions as a second argument"), and the message lists only the keys that argument accepts; the port asserts that message',
      },
    ],
  "state-machines:unit/machine/machine_by_default_test.rb › MachineByDefaultTest › should extend owner class with class methods":
    [
      {
        kind: "assert_includes",
        value: null,
        as: "assert",
        reason:
          "unit/machine/machine_by_default_test.rb:151 `assert_includes(class << @klass; ancestors; end, StateMachines::ClassMethods)` — a JS class is its own table of class methods and has no separate singleton class to list the ancestors of (`rbObjSingletonClass` raises on one, packages/ruby-compat/lib/object.ts:242); the port asserts `rbObjIsKindOf(klass, ClassMethods)`",
      },
    ],
  "state-machines:unit/machine/machine_with_integration_test.rb › MachineWithIntegrationTest › should use the custom action if specified":
    [
      {
        kind: "assert_equal",
        value: "s:save!",
        as: "assert_equal",
        reason:
          'unit/machine/machine_with_integration_test.rb:54 `assert_equal :save!, machine.action` — a JS method name cannot hold `!` or `?`, so `:save!` is `"saveBang"` (docs/ruby-ts-conventions.md)',
      },
    ],
  "state-machines:unit/machine/machine_with_transitions_test.rb › MachineWithTransitionsTest › should not allow except on option":
    [
      {
        kind: "assert_equal",
        value:
          "s:Unknown key: :except_on. Valid keys are: :from, :to, :except_from, :except_to, :if, :unless, :if_state, :unless_state, :if_all_states, :unless_all_states, :if_any_state, :unless_any_state",
        as: "assert_equal",
        reason:
          'unit/machine/machine_with_transitions_test.rb:18 `assert_equal \'Unknown key: :except_on. Valid keys are: :from, :to, :except_from, :except_t` — the port takes conditions in a second argument, so a state may be named `on` (packages/state-machines/CLAUDE.md, "`transition` takes its conditions as a second argument"), and the message lists only the keys that argument accepts; the port asserts that message',
      },
    ],
  "state-machines:unit/stdio_renderer_test.rb › STDIORendererTest › draw if unless condition": [
    {
      kind: "assert_includes",
      value: "s:parked => idling IF key_inserted?",
      as: "assert_includes",
      reason:
        "unit/stdio_renderer_test.rb:153 `assert_includes(io.string, 'parked => idling IF key_inserted?')` — a JS method name cannot hold `!` or `?`, so `key_inserted?` is `isKeyInserted` (docs/ruby-ts-conventions.md)",
    },
  ],
  "state-machines:unit/transition_collection/transition_collection_with_claims_test.rb › TransitionCollectionWithClaimsTest › reading the source state holds no lock and can transition another object":
    [
      {
        kind: "refute",
        value: null,
        as: null,
        reason:
          "unit/transition_collection/transition_collection_with_claims_test.rb:298 `refute airlock.lock_held` — `LOCK.owned?` asks whether this thread holds a Monitor; JS runs a claim to its end on one thread, so there is no lock to hold and nothing to read (packages/state-machines/lib/transition-claim.ts)",
      },
    ],
};
