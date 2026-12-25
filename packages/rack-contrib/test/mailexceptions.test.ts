import { Mail } from "@blazetrails/mail";
import { Lint, MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { MailExceptions } from "../lib/contrib/mailexceptions.js";

class TestError extends RuntimeError {}

function testException(): Error {
  try {
    throw new TestError("Suffering Succotash!");
  } catch (boom) {
    return boom as Error;
  }
}

describe("Rack::MailExceptions", () => {
  let app: RackApp;
  let env: RackEnv;
  let smtpSettings: Record<string, unknown>;

  function mailException(
    _app: RackApp,
    options: { testMode?: boolean },
    block: (mail: MailExceptions) => void,
  ): Lint {
    const middleware = new MailExceptions(app, block);
    if (options.testMode) {
      middleware.enableTestMode();
    }
    return new Lint(middleware);
  }

  beforeEach(() => {
    app = async (_env) => {
      throw new TestError("Why, I say");
    };
    env = MockRequest.envFor("/foo", { FOO: "BAR", ":method": "GET", ":input": "THE BODY" });
    smtpSettings = {
      server: "example.com",
      domain: "example.com",
      port: 500,
      authentication: "login",
      userName: "joe",
      password: "secret",
    };
  });

  it("yields a configuration object to the block when created", () => {
    let called = false;
    mailException(app, {}, (mail) => {
      called = true;
      mail.to("foo@example.org");
      mail.from("bar@example.org");
      mail.subject("[ERROR] %s");
      mail.smtp(smtpSettings);
    });
    expect(called).toBe(true);
  });

  it("generates a Mail object with configured settings", () => {
    const mailer = new MailExceptions(app, (mail) => {
      mail.to("foo@example.org");
      mail.from("bar@example.org");
      mail.subject("[ERROR] %s");
      mail.smtp(smtpSettings);
    });

    const mail = mailer["generateMail"](testException(), env);
    expect(mail.to()).toEqualRuby(["foo@example.org"]);
    expect(mail.from()).toEqualRuby(["bar@example.org"]);
    expect(mail.subject()).toBe("[ERROR] Suffering Succotash!");
    expect(mail.body()).not.toBe(null);
    expect(String(mail.body())).toMatch(/FOO:\s+"BAR"/);
    expect(String(mail.body())).toMatch(/^\s*THE BODY\s*$/m);
  });

  it("filters HTTP_EXCEPTION body", () => {
    const mailer = new MailExceptions(app, (mail) => {
      mail.to("foo@example.org");
      mail.from("bar@example.org");
      mail.subject("[ERROR] %s");
      mail.smtp(smtpSettings);
    });

    const env_ = { ...env };
    env_["HTTP_AUTHORIZATION"] = "Basic xyzzy12345";

    const mail = mailer["generateMail"](testException(), env_);
    expect(String(mail.body())).toMatch(/HTTP_AUTHORIZATION:\s+"Basic \*filtered\*"/);
  });

  it("catches exceptions raised from app, sends mail, and re-raises", async () => {
    const mailer = mailException(app, { testMode: true }, (mail) => {
      mail.to("foo@example.org");
      mail.from("bar@example.org");
      mail.subject("[ERROR] %s");
      mail.smtp(smtpSettings);
    });
    await expect(mailer.call(env)).rejects.toThrow(TestError);
    expect(env["mail.sent"]).toBe(true);
    expect(Mail.TestMailer.deliveries.length).toBe(1);
  });
});
