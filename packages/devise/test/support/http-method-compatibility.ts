import { expect } from "vitest";
import {
  TestCase as ControllerTestCaseBase,
  IntegrationTest as IntegrationTestBase,
} from "@blazetrails/actionpack/testing";
import { Notifications } from "@blazetrails/activesupport";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

export class IntegrationTest extends IntegrationTestBase {}

export class ControllerTestCase extends ControllerTestCaseBase {
  static {
    this.setup(":setupSubscriptions");
    this.teardown(":teardownSubscriptions");
  }

  _templates: string[] = [];
  _subscriber?: ReturnType<typeof Notifications.subscribe>;

  setupSubscriptions(): void {
    this._subscriber = Notifications.subscribe("!render_template.action_view", (event) => {
      const { virtual_path } = event.payload as { virtual_path: string | null };
      if (virtual_path != null) this._templates.push(virtual_path);
    });
  }

  teardownSubscriptions(): void {
    Notifications.unsubscribe(this._subscriber!);
  }
}

prepend(ControllerTestCase, {
  process(this: ControllerTestCase, ...args: unknown[]): unknown {
    this._templates = [];
    return rbCallSuper(this, ControllerTestCase.prototype.process, ...args);
  },
});

export function assertRendered(rendered: string[], options: string): void {
  const optionsSplited = options.split("/");
  expect(
    options !== "" &&
      rendered.some(
        (t) => t.split("/").slice(-optionsSplited.length).join("/") === optionsSplited.join("/"),
      ),
    `expecting <${options}> but rendering with <${rendered.join(", ")}>`,
  ).toBeTruthy();
}

rbModDefineMethod(
  ControllerTestCase,
  "assertTemplate",
  function (this: ControllerTestCase, options: string) {
    assertRendered(this._templates, options);
  },
);
