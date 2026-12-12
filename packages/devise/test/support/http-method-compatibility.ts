import { expect } from "vitest";
import {
  TestCase as ControllerTestCaseBase,
  IntegrationTest as IntegrationTestBase,
} from "@blazetrails/actionpack/testing";
import { Notifications } from "@blazetrails/activesupport";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

export class IntegrationTest extends IntegrationTestBase {}

export class ControllerTestCase extends ControllerTestCaseBase {}

const _templates: unknown[] = [];
Notifications.subscribe("!render_template.action_view", (event) => {
  _templates.push(event.payload.virtual_path);
});
prepend(ControllerTestCase, {
  process(...args: unknown[]): unknown {
    _templates.length = 0;
    return rbCallSuper(this, ControllerTestCase.prototype.process, ...args);
  },
});
rbModDefineMethod(ControllerTestCase, "assertTemplate", (options: string) => {
  expect(_templates).toContain(options);
});
