import "../../actionview/test/support/setup-compile-template.js";
import "../../nokogiri/test/support/setup-extension.js";
import "@blazetrails/activesupport/testing/autorun";
import { afterEach, beforeEach, expect } from "vitest";
import { Logger } from "@blazetrails/activesupport";
import { Test, _takeAssertions } from "@blazetrails/activesupport/testing/assertions";
import type { TestCase } from "@blazetrails/activesupport/test-case";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";

Trails.env = "test";
await import("@blazetrails/actionpack/testing");
await import("./dummy/config/environment.js");
Trails.logger = new Logger(null);
await import("./dummy/app/controllers/assigns-controller.js");
await import("./dummy/app/controllers/template-assertions-controller.js");
await import("./dummy/app/controllers/view-assigns-controller.js");

export function testCase<T extends TestCase>(klass: new (name: string) => T): () => T {
  let instance: T;

  beforeEach(async ({ task }) => {
    instance = new klass(task.name);
    (instance as { routes?: unknown }).routes = Trails.application!.routes();
    await instance.beforeSetup();
  });

  afterEach(async () => {
    instance.assertions += expect.getState().assertionCalls + _takeAssertions();
    const failures = instance.failures.length;
    for (const hook of Test.TEARDOWN_METHODS) {
      await instance.captureExceptions(() => rbFSend(instance, hook));
    }
    if (instance.failures.length > failures) throw instance.failures[failures];
  });

  return () => instance;
}
