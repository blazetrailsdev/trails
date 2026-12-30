import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { ActionMailer } from "@blazetrails/actionmailer/namespaces";
import { includedModules } from "@blazetrails/ruby-compat/include";
import { expect, it } from "vitest";
import { Application } from "../../lib/application.js";
import "../../lib/trailties/action-mailer.js";

it(
  "action_mailer.base includes the mailer test modules into an IntegrationTest loaded before boot",
  { timeout: 30_000 },
  async () => {
    class MailerIntegrationApp extends Application {}
    Application.register(MailerIntegrationApp);

    await MailerIntegrationApp.instance().initializeBang();

    const modules = includedModules(IntegrationTest);
    expect(modules).toContain(ActionMailer.TestHelper);
    expect(modules).toContain(ActionMailer.TestCase.ClearTestDeliveries);
  },
);
