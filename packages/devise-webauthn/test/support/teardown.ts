import type { TestCase } from "@blazetrails/activesupport/test-case";
import {
  Test,
  _addAssertions,
  _takeAssertions,
} from "@blazetrails/activesupport/testing/assertions";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { expect } from "vitest";

export async function teardown(testCase: TestCase): Promise<void> {
  const assertions = _takeAssertions();
  _addAssertions(assertions);
  testCase.assertions += expect.getState().assertionCalls + assertions;
  const failures = testCase.failures.length;
  for (const hook of Test.TEARDOWN_METHODS) {
    await testCase.captureExceptions(() => rbFSend(testCase, hook));
  }
  if (testCase.failures.length > failures) throw testCase.failures[failures];
}
