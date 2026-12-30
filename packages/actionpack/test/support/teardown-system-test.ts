import { expect, type TestContext } from "vitest";
import "@blazetrails/activesupport/testing/autorun";
import type { SystemTestCase } from "../../lib/action-dispatch/system-test-case.js";

export async function teardownSystemTest(
  t: SystemTestCase,
  { testCase }: TestContext,
): Promise<void> {
  const method = Reflect.get(testCase, testCase.name);
  Object.defineProperty(t, t.name, { value: method, configurable: true });
  t.assertions += expect.getState().assertionCalls;
  await t.afterTeardown();
  if (t.failures.length > 0) throw t.failures[0];
}
