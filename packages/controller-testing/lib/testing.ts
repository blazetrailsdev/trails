import type {} from "@blazetrails/actionpack/testing";
import type {} from "@blazetrails/actionview/test-case";
import { onLoad } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { TestProcess } from "./test-process.js";
import { Integration } from "./integration.js";
import { TemplateAssertions, type AssertTemplate } from "./template-assertions.js";

declare module "@blazetrails/actionpack/testing" {
  interface TestCase {
    assigns: typeof TestProcess.assigns;
    assertTemplate: AssertTemplate;
  }

  interface IntegrationTest {
    assigns: typeof TestProcess.assigns;
    assertTemplate: AssertTemplate;
  }
}

declare module "@blazetrails/actionview/test-case" {
  interface TestCase {
    assertTemplate: AssertTemplate;
  }
}

export const Testing = {
  install(): void {
    onLoad("action_controller_test_case", function (this: object) {
      include(this, TestProcess);
      include(this, TemplateAssertions);
    });

    onLoad("action_dispatch_integration_test", function (this: object) {
      include(this, TemplateAssertions);
      include(this, Integration);
      include(this, TestProcess);
    });

    onLoad("action_view_test_case", function (this: object) {
      include(this, TemplateAssertions);
    });
  },
};

const Trails = (TopLevel.Trails ??= { name: "Trails" } as NonNullable<
  typeof TopLevel.Trails
>) as NonNullable<typeof TopLevel.Trails> & { Controller: { Testing: typeof Testing } };

Trails.Controller = {
  Testing: Object.assign(Testing, { Integration, TemplateAssertions, TestProcess }),
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Testing, null, "Trails::Controller::Testing"]]);
