import { expect } from "vitest";
import type { TestCase } from "@blazetrails/activesupport/test-case";
import {
  Test,
  _addAssertions,
  _takeAssertions,
} from "@blazetrails/activesupport/testing/assertions";
import { rbFSend } from "@blazetrails/ruby-compat/object";

export interface DeviseControllerHelpers {
  signIn(resource: unknown, options?: { scope?: string }): Promise<void>;
  signOut(resourceOrScope: unknown): Promise<void>;
}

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
